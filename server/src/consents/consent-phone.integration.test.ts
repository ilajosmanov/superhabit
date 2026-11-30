import { beforeEach, expect, it, vi } from 'vite-plus/test';
import { createActor, waitFor } from 'xstate';

import { becomeAnonymous } from '@/account/anonymous';
import { setSharing } from '@/account/consent';
import { signIn } from '@/account/sign-in';
import { markSignedOut, replaceAccount } from '@/account/store';
import { send } from '@/account/sync';
import { account, LOCAL, writeAccount } from '@/storage/account';
import { migrateDatabase } from '@/storage/__fixtures__/database';
import { transact } from '@/storage/changes';
import { clearDatabase } from '@/storage/clear';
import { answerNow, POLICY_VERSION, writeSharing } from '@/storage/consent';
import { writeInstallId } from '@/storage/install';
import { enqueue } from '@/storage/outbox';

import {
  ann,
  anonymously,
  bob,
  call,
  carl,
  link,
  me,
  signIn as signInOnServer,
} from '../__fixtures__/worker';

const phone = vi.hoisted(() => ({
  cookie: '',
  google: vi.fn(),
  anonymous: vi.fn(),
  settle: vi.fn(),
  connected: true,
}));

vi.mock('expo-constants', () => ({ default: {} }));
vi.mock('expo-network', () => ({
  getNetworkStateAsync: async () => ({ isInternetReachable: phone.connected }),
}));
vi.mock('react-native-nitro-google-signin', () => ({
  GoogleOneTapSignIn: {
    configure: () => {},
    signIn: async () => ({ type: 'success', data: { idToken: 'test' } }),
  },
  isNoSavedCredentialFoundResponse: () => false,
  isSuccessResponse: () => true,
}));
vi.mock('@/account/install-facts', () => ({ adsAsked: false }));
vi.mock('@/storage/database', () => import('@/storage/__fixtures__/database'));
vi.mock('@/storage/set-files', () => ({
  settleUnasked: phone.settle,
  moveAccountFiles: async () => {},
  unaskedTraces: () => false,
}));
vi.mock('@/account/auth-client', async () => {
  const { oneAtATime } = await import('@/lib/one-at-a-time');
  return {
    TIMEOUT_MS: 20_000,
    appOrigin: () => 'reprepgo://',
    cookieTurn: oneAtATime(),
    authClient: {
      getCookie: async () => phone.cookie,
      getSession: () => authenticated(),
      signIn: { social: phone.google, anonymous: phone.anonymous },
      $fetch: async (url: string, init?: { method?: string; body?: object }) => {
        if (!phone.connected) throw new TypeError('Network request failed');
        const target = new URL(url);
        const headers = { cookie: phone.cookie, 'content-type': 'application/json' };
        const response = await call(target.pathname + target.search, {
          headers,
          method: init?.method,
          body: init?.body && JSON.stringify(init.body),
        });
        const data = response.status === 204 ? null : await response.json();
        return response.ok
          ? { data, error: null }
          : { data: null, error: { status: response.status, message: JSON.stringify(data) } };
      },
    },
  };
});

async function authenticated() {
  const user = await me(phone.cookie);
  return { data: typeof user === 'number' ? null : { user }, error: null };
}

beforeEach(async () => {
  await migrateDatabase();
  transact((tx) => {
    clearDatabase(tx);
    writeAccount(tx, LOCAL);
    writeInstallId(tx, crypto.randomUUID());
  });
  phone.cookie = '';
  phone.connected = true;
  phone.google.mockReset();
  phone.anonymous.mockReset();
  phone.settle.mockReset().mockResolvedValue(undefined);
});

it('keeps a consent answered offline while the first sign-in links to Google', async () => {
  const anonymousStarted = Promise.withResolvers<void>();
  const finishAnonymous = Promise.withResolvers<void>();
  phone.anonymous.mockImplementation(async () => {
    anonymousStarted.resolve();
    await finishAnonymous.promise;
    phone.cookie = await anonymously();
    return authenticated();
  });
  phone.google.mockImplementation(async () => {
    phone.cookie = await link(carl, phone.cookie);
    return authenticated();
  });

  const enrolling = becomeAnonymous();
  await anonymousStarted.promise;
  phone.connected = false;
  const choice = setSharing(true);
  const localAnswer = answerNow();
  phone.connected = true;
  const google = createActor(signIn).start();
  google.send({ type: 'press' });

  finishAnonymous.resolve();
  await enrolling;
  await waitFor(google, (state) => state.status === 'done');
  await choice;
  await send();

  expect(localAnswer).toBe(true);
  expect(answerNow()).toBe(true);
  expect(await me(phone.cookie)).toMatchObject({
    name: carl.name,
    consents: [{ kind: 'traces', policyVersion: POLICY_VERSION }],
  });
});

it("keeps a grant out of the other account's session before and after Replace", async () => {
  phone.cookie = await signInOnServer(ann);
  const old = await me(phone.cookie);
  if (typeof old === 'number') throw new Error('test sign-in failed');
  transact((tx) => {
    writeAccount(tx, { id: old.id, name: old.name, image: null });
    writeSharing(tx, { traces: false, policyVersion: POLICY_VERSION });
  });

  const settling = Promise.withResolvers<void>();
  const finishSettling = Promise.withResolvers<void>();
  phone.settle.mockImplementationOnce(async () => {
    settling.resolve();
    await finishSettling.promise;
  });
  phone.google.mockImplementation(async () => {
    phone.cookie = await signInOnServer(bob);
    return authenticated();
  });

  const choice = setSharing(true);
  await settling.promise;
  markSignedOut();
  const google = createActor(signIn).start();
  google.send({ type: 'press' });
  const deciding = await waitFor(google, (state) => state.matches('asking'));
  finishSettling.resolve();
  await choice;
  await send();

  expect(await me(phone.cookie)).toMatchObject({ name: bob.name, consents: [] });
  const next = deciding.context.asking?.next;
  if (!next) throw new Error('test did not reach Replace');
  google.send({ type: 'replace' });
  await replaceAccount(next);
  await send();

  expect(account()?.id).toBe(next.id);
  expect(answerNow()).toBeNull();
  expect(await me(phone.cookie)).toMatchObject({ consents: [] });
});

it('delivers an existing queued withdrawal with its recorded policy version', async () => {
  const legacyCookie = await signInOnServer(bob);
  const user = await me(legacyCookie);
  if (typeof user === 'number') throw new Error('test sign-in failed');
  const response = await call('/consent', {
    method: 'PUT',
    headers: { cookie: legacyCookie, 'content-type': 'application/json' },
    body: JSON.stringify({ kind: 'traces', policyVersion: POLICY_VERSION, granted: true }),
  });
  expect(response.status).toBe(204);
  transact((tx) => {
    writeAccount(tx, { id: user.id, name: user.name, image: null });
    writeSharing(tx, { traces: false, policyVersion: POLICY_VERSION });
    enqueue(tx, {
      entity: 'consent',
      entityId: 'traces',
      op: 'withdraw',
      data: { policyVersion: POLICY_VERSION },
    });
  });
  phone.cookie = legacyCookie;
  phone.connected = false;
  await expect(send()).rejects.toThrow('Network request failed');
  expect(await me(legacyCookie)).toMatchObject({ consents: [{ kind: 'traces' }] });

  phone.connected = true;
  await send();
  expect(await me(legacyCookie)).toMatchObject({ consents: [] });
});
