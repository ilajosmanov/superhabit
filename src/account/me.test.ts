import { createActor, waitFor } from 'xstate';
import { beforeEach, describe, expect, it, vi } from 'vite-plus/test';

import { hearAnswer } from './consent';
import { cookieTurn } from './auth-client';
import { me, sharingShown } from './me';
import { db, migrateDatabase } from '@/storage/__fixtures__/database';
import { transact } from '@/storage/changes';
import { consentsGiven, POLICY_VERSION, sharing, writeSharing } from '@/storage/consent';
import { account, LOCAL, writeAccount } from '@/storage/account';
import { enqueue } from '@/storage/outbox';
import { today } from '@/lib/day';
import { outbox, settings } from '@/storage/schema';

const fake = vi.hoisted(() => ({
  fetch: vi.fn(),
  session: vi.fn(),
  reachable: vi.fn(() => true),
}));
vi.mock('expo-constants', () => ({ default: {} }));
vi.mock('./auth-client', async () => {
  const { oneAtATime } = await import('@/lib/one-at-a-time');
  return {
    authClient: { $fetch: fake.fetch, getSession: fake.session },
    cookieTurn: oneAtATime(),
  };
});
vi.mock('react-native-nitro-google-signin', () => ({
  GoogleOneTapSignIn: { signOut: async () => {} },
}));
vi.mock('expo-file-system', () => ({
  Paths: { document: 'documents' },
  Directory: class {
    exists = false;
  },
}));
vi.mock('expo-network', () => ({
  getNetworkStateAsync: async () => ({ isInternetReachable: fake.reachable() }),
}));
vi.mock('./install-facts', () => ({ installFacts: async () => ({}) }));
vi.mock('@/storage/database', () => import('@/storage/__fixtures__/database'));

function server(consents: { kind: string; policyVersion: string }[] = []) {
  fake.fetch.mockImplementation(async (url: string) =>
    url.endsWith('/me') ? { data: { consents }, error: null } : { data: null, error: null },
  );
}
const answer = (traces: boolean, policyVersion = POLICY_VERSION) =>
  transact((tx) => writeSharing(tx, { traces, policyVersion }));
const shown = (actor: ReturnType<typeof createActor<typeof me>>) =>
  sharingShown(actor.getSnapshot(), sharing());
const sent = () => fake.fetch.mock.calls.filter(([, init]) => init?.method);

describe('the profile page', () => {
  beforeEach(async () => {
    await migrateDatabase();
    db().delete(settings).run();
    db().delete(outbox).run();
    transact((tx) => writeAccount(tx, { id: 'ann', name: 'Ann Lee', image: null }));
    fake.fetch.mockReset();
    fake.reachable.mockReturnValue(true);
    fake.session.mockResolvedValue({ data: null, error: null });
  });

  it('turns sharing off on the server; turning it on goes back when the server says no', async () => {
    answer(true);
    server();
    const actor = createActor(me).start();
    expect(shown(actor)).toBe(true);
    actor.send({ type: 'share', kind: 'traces', on: false });
    await waitFor(actor, (s) => s.matches('idle'));
    expect(sent().at(-1)?.[1]).toMatchObject({ method: 'PUT', body: { granted: false } });
    expect(consentsGiven()).toEqual([]);
    expect(db().select().from(outbox).all()).toEqual([]);

    actor.send({ type: 'share', kind: 'traces', on: true });
    actor.send({ type: 'cancel' });
    expect(actor.getSnapshot().value).toBe('idle');
    expect(shown(actor)).toBe(false);
    expect(sent()).toHaveLength(1);

    fake.fetch.mockResolvedValue({ data: null, error: { status: 500, message: 'down' } });
    actor.send({ type: 'share', kind: 'traces', on: true });
    actor.send({ type: 'agree' });
    const after = await waitFor(actor, (s) => s.matches('idle'));
    expect(after.context.error).toBe('failed');
    expect(shown(actor)).toBe(false);
    expect(consentsGiven()).toEqual([]);
  });

  it('shows the new place while the call runs, then what this phone keeps, sharing turned off elsewhere too', async () => {
    let answerShare: (answer: unknown) => void = () => {};
    fake.fetch.mockImplementation(() => new Promise((resolve) => (answerShare = resolve)));
    const actor = createActor(me).start();
    actor.send({ type: 'share', kind: 'traces', on: true });
    actor.send({ type: 'agree' });
    expect(shown(actor)).toBe(true);
    expect(consentsGiven()).toEqual([]);
    await vi.waitFor(() => expect(fake.fetch).toHaveBeenCalled());
    answerShare({ data: null, error: null });
    await waitFor(actor, (s) => s.matches('idle'));
    expect(shown(actor)).toBe(true);

    server();
    await hearAnswer();
    expect(shown(actor)).toBe(false);
  });

  it('turning sharing off offline stops it on this phone and queues it for the server', async () => {
    answer(true);
    fake.fetch.mockRejectedValue(new Error('fetch failed: Unable to resolve host'));
    const actor = createActor(me).start();
    actor.send({ type: 'share', kind: 'traces', on: false });
    const after = await waitFor(actor, (s) => s.matches('idle'));
    expect(after.context.error).toBeNull();
    expect(shown(actor)).toBe(false);
    expect(consentsGiven()).toEqual([]);
    expect(db().select().from(outbox).all()).toMatchObject([
      { entity: 'consent', op: 'withdraw', payload: { policyVersion: POLICY_VERSION } },
    ]);

    server();
    actor.send({ type: 'share', kind: 'traces', on: true });
    actor.send({ type: 'agree' });
    await waitFor(actor, (s) => s.matches('idle'));
    expect(consentsGiven()).toEqual([`traces@${POLICY_VERSION}`]);
    expect(db().select().from(outbox).all()).toEqual([]);
  });

  it('hands over to startup only once the server deleted the account, sent with the phone’s date', async () => {
    const deleted = vi.fn();
    fake.fetch.mockRejectedValueOnce(new Error('fetch failed: Unable to resolve host'));
    fake.reachable.mockReturnValue(false);
    const actor = createActor(me.provide({ actions: { deleted } })).start();
    actor.send({ type: 'askDelete' });
    actor.send({ type: 'delete' });
    await waitFor(actor, (s) => s.matches({ deleting: 'asking' }) && s.context.error !== null);
    expect(actor.getSnapshot().context.error).toBe('offline');
    expect(deleted).not.toHaveBeenCalled();

    server();
    actor.send({ type: 'delete' });
    await waitFor(actor, (s) => s.status === 'done');
    expect(sent().at(-1)).toEqual([
      expect.stringMatching(/\/account$/),
      { method: 'DELETE', headers: { 'x-phone-date': today() } },
    ]);
    expect(deleted).toHaveBeenCalledTimes(1);
  });

  it('Delete my data on a phone-only account clears the phone without asking the server', async () => {
    const deleted = vi.fn();
    transact((tx) => writeAccount(tx, LOCAL));
    const actor = createActor(me.provide({ actions: { deleted } })).start();
    actor.send({ type: 'askDelete' });
    actor.send({ type: 'delete' });
    await waitFor(actor, (s) => s.status === 'done');
    expect(fake.fetch).not.toHaveBeenCalled();
    expect(deleted).toHaveBeenCalledTimes(1);
  });

  it('Delete my data tapped while the first sync makes the account deletes that account on the server', async () => {
    const deleted = vi.fn();
    transact((tx) => writeAccount(tx, LOCAL));
    const anon = { id: 'anon', name: 'Anonymous', image: null, anonymous: true };
    const { promise: madeIt, resolve: made } = Promise.withResolvers<void>();
    const making = cookieTurn(async () => {
      await madeIt;
      transact((tx) => writeAccount(tx, anon));
    });
    fake.session.mockResolvedValue({ data: { user: anon, session: {} }, error: null });
    server();
    const actor = createActor(me.provide({ actions: { deleted } })).start();
    actor.send({ type: 'askDelete' });
    actor.send({ type: 'delete' });
    made();
    await making;
    await waitFor(actor, (s) => s.status === 'done');
    expect(sent().at(-1)?.[0]).toMatch(/\/account$/);
    expect(deleted).toHaveBeenCalledTimes(1);
  });

  it('Delete my data for an anonymous user the server already deleted just clears the phone', async () => {
    const deleted = vi.fn();
    transact((tx) =>
      writeAccount(tx, { id: 'anon', name: 'Anonymous', image: null, anonymous: true }),
    );
    fake.fetch.mockResolvedValue({ data: null, error: { status: 401, message: 'Unauthorized' } });
    const actor = createActor(me.provide({ actions: { deleted } })).start();
    actor.send({ type: 'askDelete' });
    actor.send({ type: 'delete' });
    await waitFor(actor, (s) => s.status === 'done');
    expect(deleted).toHaveBeenCalledTimes(1);
  });

  it("deletes nothing when the cookie is another account's: killed mid-sign-in, that account is taken over", async () => {
    const deleted = vi.fn();
    transact((tx) =>
      writeAccount(tx, { id: 'anon', name: 'Anonymous', image: null, anonymous: true }),
    );
    fake.session.mockResolvedValue({
      data: { user: { id: 'ann', name: 'Ann Lee', image: null, isAnonymous: false } },
      error: null,
    });
    const actor = createActor(me.provide({ actions: { deleted } })).start();
    actor.send({ type: 'askDelete' });
    actor.send({ type: 'delete' });
    await waitFor(actor, (s) => s.matches('idle'));
    expect(sent()).toEqual([]);
    expect(deleted).not.toHaveBeenCalled();
    expect(account()).toMatchObject({ id: 'ann', anonymous: false });
  });

  it("deletes nothing when it can't tell whose the cookie is", async () => {
    const deleted = vi.fn();
    transact((tx) =>
      writeAccount(tx, { id: 'anon', name: 'Anonymous', image: null, anonymous: true }),
    );
    fake.session.mockResolvedValue({
      data: null,
      error: { status: 500, statusText: 'Internal Server Error', message: 'down' },
    });
    const actor = createActor(me.provide({ actions: { deleted } })).start();
    actor.send({ type: 'askDelete' });
    actor.send({ type: 'delete' });
    await waitFor(actor, (s) => s.matches({ deleting: 'asking' }) && s.context.error !== null);
    expect(sent()).toEqual([]);
    expect(deleted).not.toHaveBeenCalled();
    expect(account()).toMatchObject({ id: 'anon' });
  });

  it('Remove from this phone, signed in: sends what is waiting first, then clears the phone and leaves the account on the server', async () => {
    const deleted = vi.fn();
    transact((tx) => enqueue(tx, { entity: 'workout', entityId: 'w1', op: 'done', data: {} }));
    fake.fetch.mockImplementation(async (url: string, init?: { body?: { changes: unknown[] } }) =>
      url.endsWith('/sync')
        ? { data: { results: init?.body?.changes.map(() => ({ ok: true })) }, error: null }
        : { data: null, error: null },
    );
    const actor = createActor(me.provide({ actions: { deleted } })).start();
    actor.send({ type: 'askRemove' });
    actor.send({ type: 'delete' });
    await waitFor(actor, (s) => s.status === 'done');
    expect(sent().map(([url]) => url)).toEqual([expect.stringMatching(/\/sync$/)]);
    expect(db().select().from(outbox).all()).toEqual([]);
    expect(deleted).toHaveBeenCalledTimes(1);
  });

  it('Remove from this phone, signed in and offline: keeps everything here, unsent work included, and says why', async () => {
    const deleted = vi.fn();
    transact((tx) => enqueue(tx, { entity: 'workout', entityId: 'w1', op: 'done', data: {} }));
    fake.fetch.mockRejectedValue(new Error('fetch failed: Unable to resolve host'));
    fake.reachable.mockReturnValue(false);
    const actor = createActor(me.provide({ actions: { deleted } })).start();
    actor.send({ type: 'askRemove' });
    actor.send({ type: 'delete' });
    await waitFor(actor, (s) => s.matches({ deleting: 'asking' }) && s.context.error !== null);
    expect(actor.getSnapshot().context.error).toBe('offline');
    expect(deleted).not.toHaveBeenCalled();
    expect(account()).toMatchObject({ id: 'ann' });
    expect(account()?.signedOut).toBeFalsy();
    expect(db().select().from(outbox).all()).toHaveLength(1);
  });

  it('Remove asked while signed in, after the session went meanwhile, removes nothing and says so', async () => {
    const deleted = vi.fn();
    const actor = createActor(me.provide({ actions: { deleted } })).start();
    actor.send({ type: 'askRemove' });
    transact((tx) =>
      writeAccount(tx, { id: 'ann', name: 'Ann Lee', image: null, signedOut: true }),
    );
    actor.send({ type: 'delete' });
    await waitFor(actor, (s) => s.matches({ deleting: 'asking' }) && s.context.error !== null);
    expect(actor.getSnapshot().context.error).toBe('signedOut');
    expect(deleted).not.toHaveBeenCalled();
    expect(fake.fetch).not.toHaveBeenCalled();
  });

  it('Remove asked while signed out, after signing in again meanwhile, removes nothing', async () => {
    const deleted = vi.fn();
    const ann = { id: 'ann', name: 'Ann Lee', image: null };
    transact((tx) => writeAccount(tx, { ...ann, signedOut: true }));
    const actor = createActor(me.provide({ actions: { deleted } })).start();
    actor.send({ type: 'askDelete' });
    transact((tx) => writeAccount(tx, ann));
    actor.send({ type: 'delete' });
    await waitFor(actor, (s) => s.matches('idle'));
    expect(deleted).not.toHaveBeenCalled();
    expect(fake.fetch).not.toHaveBeenCalled();
  });

  it('Delete my data, confirmed while a Google sign-in finishes, deletes neither account', async () => {
    const deleted = vi.fn();
    transact((tx) =>
      writeAccount(tx, { id: 'anon', name: 'Anonymous', image: null, anonymous: true }),
    );
    const actor = createActor(me.provide({ actions: { deleted } })).start();
    actor.send({ type: 'askDelete' });
    transact((tx) => writeAccount(tx, { id: 'ann', name: 'Ann Lee', image: null }));
    fake.session.mockResolvedValue({
      data: { user: { id: 'ann', name: 'Ann Lee', image: null, isAnonymous: false } },
      error: null,
    });
    actor.send({ type: 'delete' });
    await waitFor(actor, (s) => s.matches('idle'));
    expect(sent()).toEqual([]);
    expect(deleted).not.toHaveBeenCalled();
  });

  it("a delete whose answer was lost, retried after the session went with the account, says you're signed out", async () => {
    const deleted = vi.fn();
    transact((tx) => writeAccount(tx, { id: 'ann', name: 'Ann Lee', image: null }));
    fake.fetch.mockRejectedValueOnce(new Error('Network request failed'));
    const actor = createActor(me.provide({ actions: { deleted } })).start();
    actor.send({ type: 'askDelete' });
    actor.send({ type: 'delete' });
    await waitFor(actor, (s) => s.matches({ deleting: 'asking' }) && s.context.error !== null);
    expect(actor.getSnapshot().context.error).toBe('failed');

    fake.fetch.mockResolvedValue({ data: null, error: { status: 401, message: 'Unauthorized' } });
    actor.send({ type: 'delete' });
    await waitFor(
      actor,
      (s) => s.matches({ deleting: 'asking' }) && s.context.error === 'signedOut',
    );
    expect(account()).toMatchObject({ id: 'ann', signedOut: true });
    expect(deleted).not.toHaveBeenCalled();
  });

  it('Remove from this phone, signed out: the phone is cleared and no one is asked, so the account stays on the server', async () => {
    const deleted = vi.fn();
    transact((tx) =>
      writeAccount(tx, { id: 'ann', name: 'Ann Lee', image: null, signedOut: true }),
    );
    server();
    const actor = createActor(me.provide({ actions: { deleted } })).start();
    actor.send({ type: 'askDelete' });
    actor.send({ type: 'delete' });
    await waitFor(actor, (s) => s.status === 'done');
    expect(deleted).toHaveBeenCalledTimes(1);
    expect(fake.fetch).not.toHaveBeenCalled();
    expect(fake.session).not.toHaveBeenCalled();
  });

  it('Remove, tapped after another account signed in meanwhile, removes nothing and deletes nothing', async () => {
    const deleted = vi.fn();
    const ann = { id: 'ann', name: 'Ann Lee', image: null };
    transact((tx) => writeAccount(tx, { ...ann, signedOut: true }));
    server();
    const actor = createActor(me.provide({ actions: { deleted } })).start();
    actor.send({ type: 'askDelete' });
    transact((tx) => writeAccount(tx, { id: 'bob', name: 'Bob', image: null }));
    actor.send({ type: 'delete' });
    await waitFor(actor, (s) => s.matches('idle'));
    expect(deleted).not.toHaveBeenCalled();
    expect(fake.fetch).not.toHaveBeenCalled();
  });

  it('Remove from this phone says so when a no to sharing made while signed out would be lost with it', async () => {
    transact((tx) =>
      writeAccount(tx, { id: 'ann', name: 'Ann Lee', image: null, signedOut: true }),
    );
    const actor = createActor(me).start();
    actor.send({ type: 'askDelete' });
    expect(actor.getSnapshot().context.unsentNo).toBe(false);
    actor.send({ type: 'cancel' });
    actor.send({ type: 'share', kind: 'traces', on: false });
    await waitFor(actor, (s) => s.matches('idle'));
    actor.send({ type: 'askDelete' });
    expect(actor.getSnapshot().context.unsentNo).toBe(true);
  });

  it("turning sharing on while signed out says so and sends nothing: a cookie here may be another account's", async () => {
    transact((tx) =>
      writeAccount(tx, { id: 'ann', name: 'Ann Lee', image: null, signedOut: true }),
    );
    server();
    const actor = createActor(me).start();
    actor.send({ type: 'share', kind: 'traces', on: true });
    actor.send({ type: 'agree' });
    await waitFor(actor, (s) => s.matches('idle') && s.context.error === 'signedOut');
    expect(sent()).toEqual([]);
    expect(shown(actor)).toBe(false);
  });

  it('turning sharing on when the session is gone says so instead of "try again"', async () => {
    transact((tx) => writeAccount(tx, { id: 'ann', name: 'Ann Lee', image: null }));
    fake.fetch.mockResolvedValue({ data: null, error: { status: 401, message: 'Unauthorized' } });
    const actor = createActor(me).start();
    actor.send({ type: 'share', kind: 'traces', on: true });
    actor.send({ type: 'agree' });
    await waitFor(actor, (s) => s.matches('idle') && s.context.error === 'signedOut');
    expect(shown(actor)).toBe(false);
  });
});
