import { createActor, waitFor } from 'xstate';
import { beforeEach, describe, expect, it, vi } from 'vite-plus/test';

import { signIn } from './sign-in';
import { keepAccount, replaceAccount } from './store';
import { syncTurn } from './sync';
import { account, LOCAL, type Account } from '@/storage/account';
import { db, migrateDatabase } from '@/storage/__fixtures__/database';
import { challenges, outbox, runs, streakEvents, syncCursors } from '@/storage/schema';
import { db as database } from '@/storage/database';
import { clearDatabase } from '@/storage/clear';
import { POLICY_VERSION, sharing, writeSharing } from '@/storage/consent';

// Google's sheet, our server and the network are faked; the machine and the kept account are real.
const fake = vi.hoisted(() => ({
  google: {
    configure: vi.fn(),
    signIn: vi.fn(),
    createAccount: vi.fn(),
    presentExplicitSignIn: vi.fn(),
    signOut: vi.fn(async () => {}),
  },
  social: vi.fn(),
  signOut: vi.fn(async () => {}),
  /** The cookie's session as the server answers it: the anonymous user, while it exists. */
  session: vi.fn(
    async (): Promise<{
      data: { user: { id: string; name?: string; image?: null } } | null;
      error: null;
    }> => ({
      data: { user: { id: 'anon' } },
      error: null,
    }),
  ),
  cookie: vi.fn(async () => ''),
  reachable: vi.fn(),
}));
vi.mock('expo-constants', () => ({ default: {} }));
vi.mock('react-native-nitro-google-signin', () => ({
  GoogleOneTapSignIn: fake.google,
  isNoSavedCredentialFoundResponse: (r: { type: string }) => r.type === 'noSavedCredentialFound',
  isSuccessResponse: (r: { type: string }) => r.type === 'success',
}));
vi.mock('./auth-client', () => ({
  authClient: {
    signIn: { social: fake.social },
    signOut: fake.signOut,
    getSession: fake.session,
    getCookie: fake.cookie,
  },
  cookieTurn: <T>(job: () => Promise<T>) => job(),
  // As Expo Linking builds it in a release build.
  appOrigin: () => 'reprepgo://',
}));
vi.mock('expo-network', () => ({
  getNetworkStateAsync: async () => ({ isInternetReachable: fake.reachable() }),
}));
vi.mock('@/storage/database', () => import('@/storage/__fixtures__/database'));
// No folders yet: nothing recorded on this phone.
vi.mock('expo-file-system', () => ({
  Paths: { document: 'documents' },
  Directory: class {
    exists = false;
  },
}));

const picked = { type: 'success', data: { idToken: 'google-id-token' } };
const none = { type: 'noSavedCredentialFound', data: null };
const ann = { id: 'ann', name: 'Ann Lee', image: 'https://photo/ann' };
const accepted = { data: { redirect: false, token: 't', user: ann }, error: null };

function tap() {
  const actor = createActor(signIn).start();
  actor.send({ type: 'press' });
  return actor;
}
const settled = (actor: ReturnType<typeof tap>) =>
  waitFor(actor, (s) => s.matches('idle') || s.status === 'done');

describe('signing in', () => {
  beforeEach(async () => {
    await migrateDatabase();
    // Not signed in yet: the placeholder.
    keepAccount(LOCAL);
    fake.cookie.mockResolvedValue('');
  });

  it("keeps the account Google picks once our server accepts Google's token", async () => {
    fake.google.signIn.mockResolvedValue(picked);
    fake.social.mockResolvedValue(accepted);
    const actor = tap();
    expect((await settled(actor)).status).toBe('done');
    expect(fake.social).toHaveBeenCalledWith({
      provider: 'google',
      idToken: { token: 'google-id-token' },
      fetchOptions: { headers: {} },
    });
    expect(account()).toMatchObject({ ...ann, anonymous: false });
  });

  it("from an anonymous user, sends its cookie for the server's merge, and the phone's data becomes the account's", async () => {
    keepAccount({ id: 'anon', name: '', image: null, anonymous: true });
    db()
      .insert(challenges)
      .values({ id: 'c', owner: 'anon', visibility: 'private', currentVersionId: 'v' })
      .run();
    db().insert(syncCursors).values({ stream: 'changes', cursor: '42' }).run();
    fake.cookie.mockResolvedValue('better-auth.session_token=anon');
    fake.google.signIn.mockResolvedValue(picked);
    fake.social.mockResolvedValue(accepted);
    expect((await settled(tap())).status).toBe('done');
    expect(fake.social).toHaveBeenLastCalledWith(
      expect.objectContaining({
        // With a cookie the server checks the origin: without it, 403.
        fetchOptions: {
          headers: { cookie: 'better-auth.session_token=anon', 'expo-origin': 'reprepgo://' },
        },
      }),
    );
    expect(account()).toMatchObject({ id: 'ann', anonymous: false });
    // The next pull starts over: what the account holds from other phones comes down.
    expect(db().select().from(syncCursors).all()).toEqual([]);
  });

  it("over an anonymous user the server no longer has, merges nothing: it's marked for the next round to start over", async () => {
    keepAccount({ id: 'anon', name: '', image: null, anonymous: true });
    fake.session.mockResolvedValueOnce({ data: null, error: null });
    fake.google.signIn.mockResolvedValue(picked);
    fake.social.mockResolvedValue(accepted);
    fake.reachable.mockReturnValue(true);
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect((await settled(tap())).context.error).toBe('failed');
    expect(fake.social).not.toHaveBeenCalled();
    expect(account()).toMatchObject({ id: 'anon', signedOut: true });
  });

  it('over an anonymous user whose cookie a killed Google sign-in replaced, keeps that sign-in and ends the try', async () => {
    database().transaction((tx) => clearDatabase(tx));
    keepAccount({ id: 'anon', name: '', image: null, anonymous: true });
    fake.session.mockResolvedValueOnce({
      data: { user: { id: 'bob', name: 'Bob Day', image: null } },
      error: null,
    });
    fake.google.signIn.mockResolvedValue(picked);
    fake.social.mockResolvedValue(accepted);
    expect((await settled(tap())).status).toBe('done');
    // The card goes with the anonymous account, so no second sign-in starts behind it.
    expect(fake.social).not.toHaveBeenCalled();
    expect(account()).toMatchObject({ id: 'bob', anonymous: false });
  });

  describe("over another Google account's data (signed out)", () => {
    beforeEach(() => {
      database().transaction((tx) => clearDatabase(tx));
      keepAccount({ id: 'bob', name: 'Bob Day', image: null, signedOut: true });
      db()
        .insert(challenges)
        .values({ id: 'c', owner: 'bob', visibility: 'private', currentVersionId: 'v' })
        .run();
      db()
        .insert(runs)
        .values({ id: 'r', challengeId: 'c', pinnedVersionId: null, startedOn: '2026-11-10' })
        .run();
      db()
        .insert(streakEvents)
        .values({ id: 'earned:2026-11-10', day: '2026-11-10', kind: 'earned', createdAt: 1 })
        .run();
      database().transaction((tx) =>
        writeSharing(tx, { traces: true, policyVersion: POLICY_VERSION }),
      );
      fake.google.signIn.mockResolvedValue(picked);
      fake.social.mockResolvedValue(accepted);
    });

    it('asks first, and Keep them ends the new session with nothing of theirs changed', async () => {
      const actor = tap();
      const asking = await waitFor(actor, (s) => s.matches('asking'));
      expect(asking.context.asking).toMatchObject({ next: { id: 'ann' }, replacing: 'Bob Day' });
      actor.send({ type: 'keepTheirs' });
      await settled(actor);
      expect(fake.signOut).toHaveBeenCalled();
      expect(account()).toMatchObject({ id: 'bob', signedOut: true });
      expect(db().select().from(runs).all()).toHaveLength(1);
      expect(sharing()?.traces).toBe(true);
    });

    it('asks even when they have no workouts here: their answer to sharing and changes stay theirs', async () => {
      db().delete(runs).run();
      const asking = await waitFor(tap(), (s) => s.matches('asking'));
      expect(asking.context.asking).toMatchObject({ next: { id: 'ann' }, replacing: 'Bob Day' });
      expect(account()).toMatchObject({ id: 'bob', signedOut: true });
    });

    it('Sign in hands the new account over; replacing then removes their data and hands none of it on', async () => {
      const handed: Account[] = [];
      const actor = createActor(
        signIn.provide({
          actions: { replace: ({ context }) => context.asking && handed.push(context.asking.next) },
        }),
      ).start();
      actor.send({ type: 'press' });
      await waitFor(actor, (s) => s.matches('asking'));
      actor.send({ type: 'replace' });
      expect(actor.getSnapshot().status).toBe('done');
      expect(handed).toMatchObject([{ id: 'ann' }]);
      // Startup's step (`replacing`).
      await replaceAccount(handed[0] ?? LOCAL);
      expect(account()).toMatchObject({ id: 'ann', signedOut: false });
      expect(db().select().from(runs).all()).toEqual([]);
      expect(db().select().from(outbox).all()).toEqual([]);
      expect(sharing()).toBeNull();
    });
  });

  it('waits behind a running sync, so no round lands between the merge and the phone taking it', async () => {
    let finish = () => {};
    void syncTurn(() => new Promise<void>((resolve) => (finish = resolve)));
    fake.google.signIn.mockResolvedValue(picked);
    fake.social.mockResolvedValue(accepted);
    const actor = tap();
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(fake.social).not.toHaveBeenCalled();
    finish();
    expect((await settled(actor)).status).toBe('done');
    expect(account()?.id).toBe('ann');
  });

  it('offers any account on the phone when none was used here before', async () => {
    fake.google.signIn.mockResolvedValue(none);
    fake.google.createAccount.mockResolvedValue(none);
    fake.google.presentExplicitSignIn.mockResolvedValue(picked);
    fake.social.mockResolvedValue(accepted);
    expect((await settled(tap())).status).toBe('done');
    expect(account()?.id).toBe('ann');
  });

  it("goes back to the button when you close Google's sheet, saying nothing", async () => {
    fake.google.signIn.mockResolvedValue({ type: 'cancelled', data: null });
    const idle = await settled(tap());
    expect(idle.context.error).toBeNull();
    expect(account()?.id).toBe('local');
  });

  it('says why it failed, offline or not, and a second tap tries again', async () => {
    fake.google.signIn.mockResolvedValue(picked);
    fake.social.mockResolvedValue({ data: null, error: { status: 401, message: 'Invalid token' } });
    fake.reachable.mockReturnValue(true);
    const actor = tap();
    expect((await settled(actor)).context.error).toBe('failed');

    fake.social.mockRejectedValue(new Error('fetch failed: Unable to resolve host'));
    fake.reachable.mockReturnValue(false);
    actor.send({ type: 'press' });
    await waitFor(actor, (s) => s.matches('signingIn'));
    expect((await settled(actor)).context.error).toBe('offline');
    expect(account()?.id).toBe('local');

    fake.social.mockResolvedValue(accepted);
    actor.send({ type: 'press' });
    expect((await settled(actor)).status).toBe('done');
    expect(account()?.id).toBe('ann');
  });
});
