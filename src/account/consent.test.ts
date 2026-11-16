import { createActor, waitFor } from 'xstate';
import { beforeEach, describe, expect, it, vi } from 'vite-plus/test';

import { consent, hearAnswer, setSharing, tellWithdrawal } from './consent';
import { db, migrateDatabase } from '@/storage/__fixtures__/database';
import { db as database } from '@/storage/database';
import { answerNow, consentsGiven, POLICY_VERSION, sharing, writeSharing } from '@/storage/consent';
import { account, LOCAL, writeAccount } from '@/storage/account';
import { settings } from '@/storage/schema';

// Our server and the network are faked; the machines and what the phone keeps are real.
const fake = vi.hoisted(() => ({ fetch: vi.fn(), reachable: vi.fn(() => true) }));
vi.mock('expo-constants', () => ({ default: {} }));
vi.mock('./auth-client', () => ({ authClient: { $fetch: fake.fetch } }));
// share-traces.test covers Share from `local`.
vi.mock('./anonymous', () => ({ becomeAnonymous: async () => {} }));
// No trace files here (share-traces.test moves them).
vi.mock('expo-file-system', () => ({ Directory: class {}, Paths: {} }));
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
const sent = () => fake.fetch.mock.calls.filter(([, init]) => init?.method);
const done = (actor: ReturnType<typeof createActor<typeof consent>>) =>
  waitFor(actor, (s) => s.status === 'done');

/** The sheet as it opens: online, asking. */
async function asked() {
  const actor = createActor(consent).start();
  await waitFor(actor, (s) => s.matches('asking'));
  return actor;
}

describe('the consent sheet', () => {
  beforeEach(async () => {
    await migrateDatabase();
    db().delete(settings).run();
    // A server account: Share has nobody to create.
    database().transaction((tx) => writeAccount(tx, { id: 'ann', name: 'Ann Lee', image: null }));
    fake.fetch.mockReset();
    fake.reachable.mockReturnValue(true);
  });

  it('Share gives it on the server and keeps it here', async () => {
    server();
    const actor = await asked();
    actor.send({ type: 'agree' });
    await done(actor);
    expect(sent()).toEqual([
      [
        expect.stringMatching(/\/consent$/),
        {
          method: 'PUT',
          body: { kind: 'traces', policyVersion: POLICY_VERSION, granted: true },
        },
      ],
    ]);
    expect(consentsGiven()).toEqual([`traces@${POLICY_VERSION}`]);
  });

  it('a new privacy policy asks again; until then trace files name no consent', () => {
    answer(true);
    expect(answerNow()).toBe(true);
    answer(true, '2020-01-01');
    expect(answerNow()).toBeNull();
    expect(consentsGiven()).toEqual([]);
  });

  it.each(['notNow', 'dismiss'] as const)(
    '%s keeps a no here and withdraws the yes the account may have from another phone',
    async (type) => {
      server();
      const actor = await asked();
      actor.send({ type });
      await done(actor);
      expect(sharing()).toEqual({ traces: false, policyVersion: POLICY_VERSION });
      await vi.waitFor(() => expect(sent().map(([, init]) => init.body.granted)).toEqual([false]));
    },
  );

  it('a no given while nobody is on the server waits, and goes to the account you sign in to', async () => {
    database().transaction((tx) => writeAccount(tx, LOCAL));
    server();
    const actor = await asked();
    actor.send({ type: 'notNow' });
    await done(actor);
    await tellWithdrawal();
    expect(fake.fetch).not.toHaveBeenCalled();

    database().transaction((tx) => writeAccount(tx, { id: 'ann', name: 'Ann Lee', image: null }));
    await tellWithdrawal();
    expect(sent().map(([, init]) => init.body.granted)).toEqual([false]);
  });

  it("after a pull, the account's yes from another phone is kept here, unless a no of this phone's waits", async () => {
    server([{ kind: 'traces', policyVersion: POLICY_VERSION }]);
    await hearAnswer();
    expect(answerNow()).toBe(true);

    // Not now offline: its withdrawal waits, and the server's old yes doesn't undo it.
    fake.fetch.mockRejectedValue(new Error('fetch failed: Unable to resolve host'));
    await setSharing(false);
    server([{ kind: 'traces', policyVersion: POLICY_VERSION }]);
    await hearAnswer();
    expect(answerNow()).toBe(false);

    // Withdrawn on another phone, and nothing waits here: this one stops too.
    await tellWithdrawal();
    await setSharing(true);
    server();
    await hearAnswer();
    expect(answerNow()).toBe(false);
  });

  it('swiped away while Share is on its way is Not now: the yes the server takes is withdrawn there', async () => {
    let answer = () => {};
    fake.fetch.mockImplementationOnce(
      () => new Promise((resolve) => (answer = () => resolve({ data: null, error: null }))),
    );
    server();
    const actor = await asked();
    actor.send({ type: 'agree' });
    await vi.waitFor(() => expect(fake.fetch).toHaveBeenCalled());
    actor.send({ type: 'dismiss' });
    // The sheet is gone at once: done (its one close), not after the Share on its way.
    expect(actor.getSnapshot().status).toBe('done');
    answer();
    await vi.waitFor(() =>
      expect(sharing()).toEqual({ traces: false, policyVersion: POLICY_VERSION }),
    );
    await vi.waitFor(() =>
      expect(sent().map(([, init]) => init.body.granted)).toEqual([true, false]),
    );
  });

  it("isn't asked offline, where Not now would be the only answer: nothing is kept, so the next workout asks", async () => {
    fake.reachable.mockReturnValue(false);
    await done(createActor(consent).start());
    expect(sharing()).toBeNull();
  });

  it('offline, Share says so and asks again; swiped away then, nothing is answered', async () => {
    server();
    const actor = await asked();
    fake.fetch.mockRejectedValue(new Error('fetch failed: Unable to resolve host'));
    fake.reachable.mockReturnValue(false);
    actor.send({ type: 'agree' });
    await waitFor(actor, (s) => s.matches('asking') && s.context.error !== null);
    expect(actor.getSnapshot().context.error).toBe('offline');
    actor.send({ type: 'dismiss' });
    await done(actor);
    expect(sharing()).toBeNull();
  });

  it('a session the server ended says so, and Not now still works without it', async () => {
    server();
    const actor = await asked();
    fake.fetch.mockResolvedValue({ data: null, error: { status: 401, message: 'Unauthorized' } });
    actor.send({ type: 'agree' });
    await waitFor(actor, (s) => s.matches('asking') && s.context.error !== null);
    expect(actor.getSnapshot().context.error).toBe('signedOut');
    // The next launch asks to sign in; the data stays.
    expect(account()).toMatchObject({ id: 'ann', signedOut: true });

    actor.send({ type: 'notNow' });
    await done(actor);
    expect(sharing()?.traces).toBe(false);
  });
});
