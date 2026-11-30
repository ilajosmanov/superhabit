import { createActor, waitFor } from 'xstate';
import { beforeEach, expect, it, vi } from 'vite-plus/test';

import { adsOnWhereNotAsked, setAds } from './ads';
import { askConsent } from './ask-consent';
import { hearAnswer, setSharing } from './consent';
import {
  ADS_POLICY_VERSION,
  adsAnswered,
  adsGiven,
  forgetAccount,
  forgetAds,
  markSignedOut,
} from './store';
import { send } from './sync';
import { migrateDatabase } from '@/storage/__fixtures__/database';
import { account, LOCAL, writeAccount } from '@/storage/account';
import { transact } from '@/storage/changes';
import { clearDatabase } from '@/storage/clear';
import { answerNow, consentsGiven, POLICY_VERSION } from '@/storage/consent';
import { writeInstallId } from '@/storage/install';

const fake = vi.hoisted(() => ({ fetch: vi.fn(), adsAsked: false }));
const INSTALL = { installId: 'install-1', referrer: null, installedAt: 1_700_000_000_000 };
const ann = { id: 'ann', name: 'Ann Lee', image: null };
vi.mock('./install-facts', () => ({
  get adsAsked() {
    return fake.adsAsked;
  },
  installFacts: async () => INSTALL,
}));
vi.mock('expo-constants', () => ({ default: {} }));
vi.mock('./auth-client', async () => ({
  authClient: { $fetch: fake.fetch },
  cookieTurn: (await import('@/lib/one-at-a-time')).oneAtATime(),
}));
vi.mock('expo-file-system', () => ({ Directory: class {}, Paths: {} }));
vi.mock('expo-network', () => ({}));
vi.mock('@/storage/database', () => import('@/storage/__fixtures__/database'));

function server(consents: { kind: string; policyVersion: string }[] = [], asksAds = true) {
  fake.fetch.mockImplementation(async (url: string) =>
    url.endsWith('/me')
      ? { data: { consents, asksAds }, error: null }
      : { data: null, error: null },
  );
}

const sent = () => fake.fetch.mock.calls.flatMap(([, init]) => (init?.method ? [init.body] : []));
const choice = (kind: 'traces' | 'ads', granted: boolean) =>
  expect.objectContaining({ kind, granted });

function asked() {
  return createActor(askConsent).start();
}
const done = (actor: ReturnType<typeof asked>) => waitFor(actor, (s) => s.status === 'done');

beforeEach(async () => {
  await migrateDatabase();
  transact((tx) => {
    clearDatabase(tx);
    writeAccount(tx, ann);
    writeInstallId(tx, crypto.randomUUID());
  });
  fake.fetch.mockReset();
  fake.adsAsked = false;
  server();
});

it('keeps choices made offline and sends both on reconnect, with install facts only for ads', async () => {
  fake.adsAsked = true;
  fake.fetch.mockRejectedValue(new Error('Network request failed'));
  const actor = asked();
  actor.send({ type: 'acceptAll' });
  await done(actor);
  expect(consentsGiven()).toEqual([`traces@${POLICY_VERSION}`]);
  expect(adsGiven()).toBe(true);
  expect(sent()).toEqual([]);
  await expect(send()).rejects.toThrow('Network request failed');

  server();
  fake.fetch.mockClear();
  await send();
  expect(sent()).toEqual([
    expect.objectContaining({ kind: 'traces', policyVersion: POLICY_VERSION, granted: true }),
    expect.objectContaining({
      kind: 'ads',
      policyVersion: ADS_POLICY_VERSION,
      granted: true,
      install: INSTALL,
    }),
  ]);
  expect(sent()[0]).not.toHaveProperty('install');
});

it.each(['save', 'dismiss'] as const)(
  '%s with both off withdraws training from another phone and keeps an ads no here',
  async (type) => {
    fake.adsAsked = true;
    const actor = asked();
    actor.send({ type });
    await done(actor);
    expect(answerNow()).toBe(false);
    expect(adsGiven()).toBe(false);
    await send();
    expect(sent()).toEqual([choice('traces', false)]);
  },
);

it('a no on the local account waits for the account it signs in to', async () => {
  transact((tx) => writeAccount(tx, LOCAL));
  await setSharing(false);
  await send();
  expect(sent()).toEqual([]);

  transact((tx) => writeAccount(tx, ann));
  await send();
  expect(sent()).toEqual([choice('traces', false)]);
});

it('keeps a local answer while it is queued, then follows a change from another phone', async () => {
  server([{ kind: 'traces', policyVersion: POLICY_VERSION }]);
  await hearAnswer();
  expect(answerNow()).toBe(true);
  await setSharing(false);
  await hearAnswer();
  expect(answerNow()).toBe(false);

  await send();
  await setSharing(true);
  server();
  await hearAnswer();
  expect(answerNow()).toBe(true);
  await send();
  await hearAnswer();
  expect(answerNow()).toBe(false);
});

it('dismissing while choices are saving leaves sharing off and sends no ads install', async () => {
  fake.adsAsked = true;
  const actor = asked();
  actor.send({ type: 'acceptAll' });
  actor.send({ type: 'dismiss' });
  await done(actor);
  await send();
  expect(answerNow()).toBe(false);
  expect(adsGiven()).toBe(false);
  expect(sent()).toEqual([choice('traces', false), choice('ads', false)]);
});

it('retains the withdrawal when the user turns sharing back on before reconnecting', async () => {
  await setSharing(false);
  await setSharing(true);
  await send();
  expect(sent()).toEqual([choice('traces', false), choice('traces', true)]);
});

it('a 401 leaves the unsent decision in place and the next session can send it', async () => {
  await setSharing(true);
  fake.fetch.mockResolvedValue({ data: null, error: { status: 401 } });
  await expect(send()).rejects.toThrow('the server no longer knows this session');
  expect(account()).toMatchObject({ signedOut: true });
  expect(answerNow()).toBe(true);

  transact((tx) => writeAccount(tx, ann));
  fake.fetch.mockClear();
  server();
  await send();
  expect(sent()).toEqual([choice('traces', true)]);
});

it('where the server says to ask, nothing goes to Meta until the sheet is answered', async () => {
  fake.adsAsked = true;
  await adsOnWhereNotAsked();
  await send();
  expect(sent()).toEqual([]);
  expect(adsGiven()).toBe(false);
  expect(asked().getSnapshot().context.asksAds).toBe(true);
});

it('where the server says to default ads on, the sheet asks only about training', async () => {
  fake.adsAsked = true;
  server([], false);
  await adsOnWhereNotAsked();
  await send();
  expect(sent()).toEqual([
    expect.objectContaining({ kind: 'ads', granted: true, install: INSTALL }),
  ]);
  expect(adsGiven()).toBe(true);

  const actor = asked();
  expect(actor.getSnapshot().context.asksAds).toBe(false);
  actor.send({ type: 'dismiss' });
  await done(actor);
  await send();
  expect(sent()).toEqual([choice('ads', true), choice('traces', false)]);
  expect(adsGiven()).toBe(true);
});

it('a no while the server is deciding wins over Meta on by default', async () => {
  fake.adsAsked = true;
  const deciding = Promise.withResolvers<void>();
  fake.fetch.mockImplementationOnce(async () => {
    await deciding.promise;
    return { data: { asksAds: false }, error: null };
  });
  const defaulting = adsOnWhereNotAsked();
  await setAds(false);
  deciding.resolve();
  await defaulting;
  await send();
  expect(sent()).toEqual([]);
  expect(adsGiven()).toBe(false);
});

it('a no to Meta outlives Delete my data and starting over', async () => {
  fake.adsAsked = true;
  server([], false);
  await setAds(false);
  await forgetAccount();
  expect(adsAnswered()).toBe(true);
  transact((tx) => {
    forgetAds(tx);
    writeAccount(tx, ann);
  });
  await adsOnWhereNotAsked();
  await send();
  expect(sent()).toEqual([]);
  expect(adsGiven()).toBe(false);
});

it('turning ads off while offline keeps them off and withdraws a previous grant', async () => {
  await setAds(true);
  await send();
  fake.fetch.mockClear();
  fake.fetch.mockRejectedValue(new Error('Network request failed'));
  await setAds(false);
  expect(adsGiven()).toBe(false);
  await expect(send()).rejects.toThrow('Network request failed');

  fake.fetch.mockClear();
  server([], false);
  await send();
  await adsOnWhereNotAsked();
  expect(sent()).toEqual([choice('ads', false)]);
  expect(adsGiven()).toBe(false);
});

it('an acknowledgement drops only the decision it sent', async () => {
  await setSharing(true);
  const started = Promise.withResolvers<void>();
  const finish = Promise.withResolvers<void>();
  fake.fetch.mockImplementationOnce(async () => {
    started.resolve();
    await finish.promise;
    return { data: null, error: null };
  });
  const sending = send();
  await started.promise;
  await setSharing(false);
  finish.resolve();
  await sending;
  expect(sent()).toEqual([choice('traces', true), choice('traces', false)]);
  expect(answerNow()).toBe(false);
});

it('keeps an ads withdrawal queued if the account signs out during trace withdrawal', async () => {
  await setAds(true);
  await send();
  await setSharing(false);
  await setAds(false);
  fake.fetch.mockClear();
  fake.fetch.mockImplementationOnce(async () => {
    markSignedOut();
    return { data: null, error: null };
  });

  await send();
  expect(sent()).toEqual([choice('traces', false)]);

  transact((tx) => writeAccount(tx, ann));
  await send();
  expect(sent()).toEqual([choice('traces', false), choice('ads', false)]);
});
