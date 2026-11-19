import { createActor, toPromise, waitFor } from 'xstate';
import { beforeEach, describe, expect, it, vi } from 'vite-plus/test';

import { authClient } from './auth-client';
import { checkSession, signOut } from './session';
import { signIn } from './sign-in';
import { syncTurn } from './sync';
import { keepAccount, keepSignIn, markSignedOut } from './store';
import { account, LOCAL } from '@/storage/account';
import { db, migrateDatabase } from '@/storage/__fixtures__/database';
import { challenges } from '@/storage/schema';

const fake = vi.hoisted(() => {
  const fetch = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>();
  vi.stubGlobal('fetch', fetch);
  return { fetch, cookies: new Map<string, string>() };
});
vi.mock('expo-constants', () => ({ default: {} }));
vi.mock('@better-auth/expo/client', () => {
  const header = () => [...fake.cookies].map(([name, value]) => `${name}=${value}`).join('; ');
  return {
    expoClient: () => ({
      id: 'expo',
      getActions: () => ({ getCookie: async () => header() }),
      fetchPlugins: [
        {
          id: 'expo',
          name: 'Expo',
          init: async (url: string, options?: { headers?: object }) => ({
            url,
            options: { ...options, headers: { ...options?.headers, cookie: header() } },
          }),
          hooks: {
            onSuccess: async ({ response }: { response: Response }) => {
              const set = response.headers.get('set-cookie');
              if (!set) return;
              await Promise.resolve();
              const [name = '', value = ''] = set.split(';')[0].split('=');
              if (/max-age=0/i.test(set)) fake.cookies.delete(name);
              else fake.cookies.set(name, value);
            },
          },
        },
      ],
    }),
  };
});
vi.mock('expo-secure-store', () => ({}));
vi.mock('expo-linking', () => ({ createURL: () => 'reprepgo://' }));
vi.mock('@/storage/database', () => import('@/storage/__fixtures__/database'));
vi.mock('expo-file-system', () => ({ Paths: { document: 'documents' }, Directory: class {} }));
vi.mock('expo-network', () => ({}));
vi.mock('react-native-nitro-google-signin', () => ({
  GoogleOneTapSignIn: {
    configure: () => {},
    signIn: async () => ({ type: 'success', data: { idToken: 'google-id-token' } }),
    signOut: async () => {},
  },
  isNoSavedCredentialFoundResponse: () => false,
  isSuccessResponse: (r: { type: string }) => r.type === 'success',
}));

const ann = { id: 'ann', name: 'Ann Lee', image: null };
const check = () => toPromise(createActor(checkSession).start());

const json = (body: unknown, status = 200, cookie?: string) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', ...(cookie && { 'set-cookie': cookie }) },
  });
const session = (user: { id: string; name: string; image: string | null }) => ({
  user,
  session: { id: 's', userId: user.id, expiresAt: '2027-11-11T00:00:00Z' },
});
function later() {
  let answer: ((response: Response) => void) | undefined;
  fake.fetch.mockImplementationOnce(
    (_url, init) =>
      new Promise((resolve, reject) => {
        answer = resolve;
        init?.signal?.addEventListener('abort', () => reject(init.signal?.reason));
      }),
  );
  return async (response: Response) => {
    await vi.waitFor(() => expect(answer).toBeDefined());
    answer?.(response);
  };
}
const EXPIRED = 'better-auth.session_token=; Max-Age=0; Path=/';
const signedInAgain = () =>
  json(
    { redirect: false, token: 'new', user: ann },
    200,
    'better-auth.session_token=new; Max-Age=31536000; Path=/',
  );
async function signInAgain() {
  const actor = createActor(signIn).start();
  actor.send({ type: 'press' });
  await waitFor(actor, (s) => s.status === 'done', { timeout: 1_000 });
}

describe('the session check at launch', () => {
  beforeEach(async () => {
    await migrateDatabase();
    keepAccount(ann);
    fake.fetch.mockReset();
    fake.cookies.clear();
    fake.cookies.set('better-auth.session_token', 'old');
  });

  it('changes nothing offline: the client throws when the server is out of reach', async () => {
    fake.fetch.mockRejectedValue(new TypeError('Network request failed'));
    expect(await check()).toBe('unknown');
    expect(account()).toMatchObject({ id: 'ann', signedOut: false });
  });

  it('marks you signed out, data kept, only when the server says the session is gone', async () => {
    fake.fetch.mockResolvedValueOnce(json({ message: 'down' }, 500));
    expect(await check()).toBe('unknown');
    expect(account()?.signedOut).toBe(false);

    fake.fetch.mockResolvedValueOnce(json(null, 200, EXPIRED));
    expect(await check()).toBe('gone');
    expect(account()).toMatchObject({ id: 'ann', signedOut: true });
  });

  it('never takes in another account: that would clear the database under open screens', async () => {
    fake.fetch.mockResolvedValueOnce(json(session({ id: 'bob', name: 'Bob Day', image: null })));
    expect(await check()).toBe('unknown');
    expect(account()).toMatchObject({ id: 'ann', name: 'Ann Lee' });
  });

  it("an answer for an account that signed out meanwhile doesn't touch the one signed in now", async () => {
    const answer = later();
    const checking = check();
    keepAccount({ id: 'bob', name: 'Bob Day', image: null });
    await answer(json(null));
    expect(await checking).toBe('unknown');
    expect(account()).toMatchObject({ id: 'bob', signedOut: false });
  });

  it('an answer from before the same account signed in again leaves the new session alone', async () => {
    const answer = later();
    const checking = check();
    markSignedOut();
    await keepSignIn(ann);
    await answer(json(null));
    expect(await checking).toBe('unknown');
    expect(account()).toMatchObject({ id: 'ann', signedOut: false });
  });

  it("a check stopped before its answer came can't sign out, or touch the cookie of the sign-in after it", async () => {
    const answer = later();
    const actor = createActor(checkSession).start();
    await vi.waitFor(() => expect(fake.fetch).toHaveBeenCalledTimes(1));
    actor.stop();
    fake.fetch.mockResolvedValueOnce(signedInAgain());
    await signInAgain();

    await answer(json(null, 200, EXPIRED));
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(await authClient.getCookie()).toBe('better-auth.session_token=new');
    expect(account()).toMatchObject({ id: 'ann', signedOut: false });
  });

  it('a sign-in waits for a stopped check whose answer was already coming in to write it first', async () => {
    let body: ReadableStreamDefaultController<Uint8Array> | undefined;
    const stream = new ReadableStream<Uint8Array>({
      start: (controller) => void (body = controller),
    });
    fake.fetch.mockResolvedValueOnce(
      new Response(stream, {
        headers: { 'content-type': 'application/json', 'set-cookie': EXPIRED },
      }),
    );
    const actor = createActor(checkSession).start();
    await vi.waitFor(() => expect(fake.fetch).toHaveBeenCalledTimes(1));
    actor.stop();
    fake.fetch.mockResolvedValueOnce(signedInAgain());
    const signingIn = signInAgain();
    await new Promise((resolve) => setTimeout(resolve, 20));
    body?.enqueue(new TextEncoder().encode('null'));
    body?.close();
    await signingIn;
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(await authClient.getCookie()).toBe('better-auth.session_token=new');
  });

  it('brings your name and photo up to date', async () => {
    fake.fetch.mockResolvedValueOnce(
      json(session({ id: 'ann', name: 'Ann Lee-Smith', image: 'https://photo/ann' })),
    );
    expect(await check()).toBe('ok');
    expect(account()).toMatchObject({ name: 'Ann Lee-Smith', image: 'https://photo/ann' });
  });

  it('takes over the session the cookie holds when the app was killed before keeping a sign-in or Share', async () => {
    keepAccount(LOCAL);
    fake.fetch.mockResolvedValueOnce(json(session({ id: 'anon', name: 'Anonymous', image: null })));
    expect(await check()).toBe('ok');
    expect(account()).toMatchObject({ id: 'anon' });

    keepAccount({ id: 'anon', name: 'Anonymous', image: null, anonymous: true });
    fake.fetch.mockResolvedValueOnce(json(session(ann)));
    expect(await check()).toBe('ok');
    expect(account()).toMatchObject({ id: 'ann', anonymous: false });
  });

  it('signing out ends the session, then keeps everything on this phone for your next sign-in', async () => {
    db()
      .insert(challenges)
      .values({ id: 'c', owner: 'ann', visibility: 'private', currentVersionId: 'v' })
      .run();
    let answer = () => {};
    fake.fetch.mockImplementationOnce(
      () =>
        new Promise((resolve) => (answer = () => resolve(json({ success: true }, 200, EXPIRED)))),
    );
    const done = toPromise(createActor(signOut).start());
    await vi.waitFor(() => expect(fake.fetch).toHaveBeenCalled());
    expect(account()?.signedOut).toBeFalsy();
    answer();
    await done;
    expect(account()).toMatchObject({ id: 'ann', signedOut: true });
    expect(await authClient.getCookie()).toBe('');
    expect(db().select().from(challenges).all()).toHaveLength(1);
  });

  it("takes over the session in sync's turn, never under a running round", async () => {
    keepAccount(LOCAL);
    let roundDone = () => {};
    void syncTurn(() => new Promise<void>((resolve) => (roundDone = resolve)));
    fake.fetch.mockResolvedValueOnce(json(session({ id: 'anon', name: 'Anonymous', image: null })));
    const checking = check();
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(account()?.id).toBe('local');
    roundDone();
    expect(await checking).toBe('ok');
    expect(account()?.id).toBe('anon');
  });

  it('asks nothing for the placeholder: it has no session to lose', async () => {
    fake.cookies.clear();
    keepAccount(LOCAL);
    expect(await check()).toBe('unknown');
    expect(fake.fetch).not.toHaveBeenCalled();
    expect(account()).toMatchObject(LOCAL);
  });
});
