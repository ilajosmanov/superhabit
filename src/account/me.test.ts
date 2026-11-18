import { createActor, waitFor } from 'xstate';
import { beforeEach, describe, expect, it, vi } from 'vite-plus/test';

import { hearAnswer } from './consent';
import { me, sharingShown } from './me';
import { db, migrateDatabase } from '@/storage/__fixtures__/database';
import { db as database } from '@/storage/database';
import { consentsGiven, POLICY_VERSION, sharing, writeSharing } from '@/storage/consent';
import { account, LOCAL, writeAccount } from '@/storage/account';
import { enqueue } from '@/storage/outbox';
import { outbox, settings } from '@/storage/schema';

// Our server and the network are faked; the machines and what the phone keeps are real.
const fake = vi.hoisted(() => ({
  fetch: vi.fn(),
  session: vi.fn(),
  signOut: vi.fn(),
  reachable: vi.fn(() => true),
}));
vi.mock('expo-constants', () => ({ default: {} }));
vi.mock('./auth-client', () => ({
  authClient: { $fetch: fake.fetch, getSession: fake.session, signOut: fake.signOut },
  cookieTurn: <T>(job: () => Promise<T>) => job(),
}));
vi.mock('react-native-nitro-google-signin', () => ({
  GoogleOneTapSignIn: { signOut: async () => {} },
}));
// No folders: nothing recorded on this phone.
vi.mock('expo-file-system', () => ({
  Paths: { document: 'documents' },
  Directory: class {
    exists = false;
  },
}));
vi.mock('expo-network', () => ({
  getNetworkStateAsync: async () => ({ isInternetReachable: fake.reachable() }),
}));
vi.mock('@/storage/database', () => import('@/storage/__fixtures__/database'));

/** The server's answers: `/me` with these consents, and yes to everything else. */
function server(consents: { kind: string; policyVersion: string }[] = []) {
  fake.fetch.mockImplementation(async (url: string) =>
    url.endsWith('/me') ? { data: { consents }, error: null } : { data: null, error: null },
  );
}
/** An answer this phone already has. */
const answer = (traces: boolean, policyVersion = POLICY_VERSION) =>
  database().transaction((tx) => writeSharing(tx, { traces, policyVersion }));
/** Where the switch stands, with the answer read as the shared snapshot reads it. */
const shown = (actor: ReturnType<typeof createActor<typeof me>>) =>
  sharingShown(actor.getSnapshot(), sharing());
const sent = () => fake.fetch.mock.calls.filter(([, init]) => init?.method);

describe('the profile page', () => {
  beforeEach(async () => {
    await migrateDatabase();
    db().delete(settings).run();
    db().delete(outbox).run();
    // A server account, as after Share or sign-in.
    database().transaction((tx) => writeAccount(tx, { id: 'ann', name: 'Ann Lee', image: null }));
    fake.fetch.mockReset();
    fake.reachable.mockReturnValue(true);
    // The cookie's session, as the server answers it: none unless a test says so.
    fake.session.mockResolvedValue({ data: null, error: null });
  });

  it('turns sharing off on the server; turning it on goes back when the server says no', async () => {
    answer(true);
    server();
    const actor = createActor(me).start();
    expect(shown(actor)).toBe(true);
    actor.send({ type: 'share', on: false });
    await waitFor(actor, (s) => s.matches('idle'));
    expect(sent().at(-1)?.[1]).toMatchObject({ method: 'PUT', body: { granted: false } });
    expect(consentsGiven()).toEqual([]);
    expect(db().select().from(outbox).all()).toEqual([]);

    // Cancelling what's shared turns nothing on.
    actor.send({ type: 'share', on: true });
    actor.send({ type: 'cancel' });
    expect(actor.getSnapshot().value).toBe('idle');
    expect(shown(actor)).toBe(false);
    expect(sent()).toHaveLength(1);

    fake.fetch.mockResolvedValue({ data: null, error: { status: 500, message: 'down' } });
    actor.send({ type: 'share', on: true });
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
    actor.send({ type: 'share', on: true });
    actor.send({ type: 'agree' });
    expect(shown(actor)).toBe(true);
    expect(consentsGiven()).toEqual([]);
    await vi.waitFor(() => expect(fake.fetch).toHaveBeenCalled());
    answerShare({ data: null, error: null });
    await waitFor(actor, (s) => s.matches('idle'));
    expect(shown(actor)).toBe(true);

    // The server says it was turned off on another phone: the switch follows, though nothing ran here.
    server();
    await hearAnswer();
    expect(shown(actor)).toBe(false);
  });

  it('turning sharing off offline stops it on this phone and queues it for the server', async () => {
    answer(true);
    fake.fetch.mockRejectedValue(new Error('fetch failed: Unable to resolve host'));
    const actor = createActor(me).start();
    actor.send({ type: 'share', on: false });
    const after = await waitFor(actor, (s) => s.matches('idle'));
    expect(after.context.error).toBeNull();
    expect(shown(actor)).toBe(false);
    expect(consentsGiven()).toEqual([]);
    expect(db().select().from(outbox).all()).toMatchObject([
      { entity: 'consent', op: 'withdraw', payload: { policyVersion: POLICY_VERSION } },
    ]);

    // Back online, sharing again: the queued withdrawal mustn't undo it later.
    server();
    actor.send({ type: 'share', on: true });
    actor.send({ type: 'agree' });
    await waitFor(actor, (s) => s.matches('idle'));
    expect(consentsGiven()).toEqual([`traces@${POLICY_VERSION}`]);
    expect(db().select().from(outbox).all()).toEqual([]);
  });

  it('hands over to startup only once the server deleted the account', async () => {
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
    expect(sent().at(-1)).toEqual([expect.stringMatching(/\/account$/), { method: 'DELETE' }]);
    expect(deleted).toHaveBeenCalledTimes(1);
  });

  it('Delete my data on a phone-only account clears the phone without asking the server', async () => {
    const deleted = vi.fn();
    database().transaction((tx) => writeAccount(tx, LOCAL));
    const actor = createActor(me.provide({ actions: { deleted } })).start();
    actor.send({ type: 'askDelete' });
    actor.send({ type: 'delete' });
    await waitFor(actor, (s) => s.status === 'done');
    expect(fake.fetch).not.toHaveBeenCalled();
    expect(deleted).toHaveBeenCalledTimes(1);
  });

  it('Delete my data for an anonymous user the server already deleted just clears the phone', async () => {
    const deleted = vi.fn();
    database().transaction((tx) =>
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
    database().transaction((tx) =>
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
    database().transaction((tx) =>
      writeAccount(tx, { id: 'anon', name: 'Anonymous', image: null, anonymous: true }),
    );
    fake.session.mockResolvedValue({
      data: null,
      error: { status: 500, statusText: 'Internal Server Error', message: 'down' },
    });
    const actor = createActor(me.provide({ actions: { deleted } })).start();
    actor.send({ type: 'askDelete' });
    actor.send({ type: 'delete' });
    // Back in the dialog, saying why.
    await waitFor(actor, (s) => s.matches({ deleting: 'asking' }) && s.context.error !== null);
    expect(sent()).toEqual([]);
    expect(deleted).not.toHaveBeenCalled();
    expect(account()).toMatchObject({ id: 'anon' });
  });

  it('signs out offline too, sending nothing first: everything stays on this phone, marked signed out', async () => {
    database().transaction((tx) =>
      enqueue(tx, { entity: 'workout', entityId: 'w1', op: 'done', data: {} }),
    );
    fake.fetch.mockRejectedValue(new Error('fetch failed: Unable to resolve host'));
    fake.signOut.mockRejectedValue(new Error('fetch failed: Unable to resolve host'));
    fake.reachable.mockReturnValue(false);
    const actor = createActor(me).start();
    actor.send({ type: 'askSignOut' });
    actor.send({ type: 'signOut' });
    // While it runs, the dialog's buttons are off: it says so.
    expect(actor.getSnapshot().can({ type: 'signOut' })).toBe(false);
    await waitFor(actor, (s) => s.matches('idle'));
    expect(account()).toMatchObject({ id: 'ann', signedOut: true });
    expect(fake.signOut).toHaveBeenCalledTimes(1);
    expect(sent()).toEqual([]);
    expect(db().select().from(outbox).all()).toHaveLength(1);
  });

  it("a delete whose answer was lost, retried after the session went with the account, says you're signed out", async () => {
    const deleted = vi.fn();
    database().transaction((tx) => writeAccount(tx, { id: 'ann', name: 'Ann Lee', image: null }));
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
    // Profile offers signing in again; nothing here is cleared.
    expect(account()).toMatchObject({ id: 'ann', signedOut: true });
    expect(deleted).not.toHaveBeenCalled();
  });

  it('Remove from this phone, signed out: the phone is cleared and no one is asked, so the account stays on the server', async () => {
    const deleted = vi.fn();
    database().transaction((tx) =>
      writeAccount(tx, { id: 'ann', name: 'Ann Lee', image: null, signedOut: true }),
    );
    server();
    const actor = createActor(me.provide({ actions: { deleted } })).start();
    actor.send({ type: 'askDelete' });
    actor.send({ type: 'delete' });
    await waitFor(actor, (s) => s.status === 'done');
    expect(deleted).toHaveBeenCalledTimes(1);
    // A cookie here may be another account's: nothing goes to the server.
    expect(fake.fetch).not.toHaveBeenCalled();
    expect(fake.session).not.toHaveBeenCalled();
  });

  it('Remove, tapped after signing in again meanwhile, removes nothing and deletes nothing', async () => {
    const deleted = vi.fn();
    const ann = { id: 'ann', name: 'Ann Lee', image: null };
    database().transaction((tx) => writeAccount(tx, { ...ann, signedOut: true }));
    server();
    const actor = createActor(me.provide({ actions: { deleted } })).start();
    actor.send({ type: 'askDelete' });
    database().transaction((tx) => writeAccount(tx, ann));
    actor.send({ type: 'delete' });
    await waitFor(actor, (s) => s.matches('idle'));
    expect(deleted).not.toHaveBeenCalled();
    expect(fake.fetch).not.toHaveBeenCalled();
  });

  it('Remove from this phone says so when a no to sharing made while signed out would be lost with it', async () => {
    database().transaction((tx) =>
      writeAccount(tx, { id: 'ann', name: 'Ann Lee', image: null, signedOut: true }),
    );
    const actor = createActor(me).start();
    actor.send({ type: 'askDelete' });
    expect(actor.getSnapshot().context.unsentNo).toBe(false);
    actor.send({ type: 'cancel' });
    // Turned off while signed out: the withdrawal waits for a session.
    actor.send({ type: 'share', on: false });
    await waitFor(actor, (s) => s.matches('idle'));
    actor.send({ type: 'askDelete' });
    expect(actor.getSnapshot().context.unsentNo).toBe(true);
  });

  it("turning sharing on while signed out says so and sends nothing: a cookie here may be another account's", async () => {
    database().transaction((tx) =>
      writeAccount(tx, { id: 'ann', name: 'Ann Lee', image: null, signedOut: true }),
    );
    server();
    const actor = createActor(me).start();
    actor.send({ type: 'share', on: true });
    actor.send({ type: 'agree' });
    await waitFor(actor, (s) => s.matches('idle') && s.context.error === 'signedOut');
    expect(sent()).toEqual([]);
    expect(shown(actor)).toBe(false);
  });

  it('turning sharing on when the session is gone says so instead of "try again"', async () => {
    database().transaction((tx) => writeAccount(tx, { id: 'ann', name: 'Ann Lee', image: null }));
    fake.fetch.mockResolvedValue({ data: null, error: { status: 401, message: 'Unauthorized' } });
    const actor = createActor(me).start();
    actor.send({ type: 'share', on: true });
    actor.send({ type: 'agree' });
    await waitFor(actor, (s) => s.matches('idle') && s.context.error === 'signedOut');
    expect(shown(actor)).toBe(false);
  });
});
