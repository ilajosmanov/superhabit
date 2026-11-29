import { beforeEach, describe, expect, it, vi } from 'vite-plus/test';

import { becomeAnonymous } from './anonymous';
import { account, LOCAL, writeAccount } from '@/storage/account';
import { clearDatabase } from '@/storage/clear';
import { db, migrateDatabase } from '@/storage/__fixtures__/database';
import { transact } from '@/storage/changes';
import { challenges } from '@/storage/schema';

const fake = vi.hoisted(() => ({ anonymous: vi.fn(), session: vi.fn() }));
vi.mock('./auth-client', async () => {
  const { oneAtATime } = await import('@/lib/one-at-a-time');
  return {
    authClient: { signIn: { anonymous: fake.anonymous }, getSession: fake.session },
    cookieTurn: oneAtATime(),
  };
});
vi.mock('@/storage/database', () => import('@/storage/__fixtures__/database'));
vi.mock('expo-file-system', () => ({
  Paths: { document: 'documents' },
  Directory: class {
    exists = false;
  },
}));

const user = (id: string) => ({
  data: { token: 't', user: { id, name: 'Anonymous', isAnonymous: true } },
  error: null,
});

describe('an anonymous user on the server', () => {
  beforeEach(async () => {
    await migrateDatabase();
    transact((tx) => {
      clearDatabase(tx);
      writeAccount(tx, LOCAL);
    });
    db()
      .insert(challenges)
      .values({ id: 'c', owner: 'local', visibility: 'private', currentVersionId: 'v' })
      .run();
    fake.anonymous.mockReset();
    fake.session.mockReset();
    fake.session.mockResolvedValue({ data: null, error: null });
  });

  it('Share before signing in makes one, and the phone data becomes theirs; once is enough', async () => {
    fake.anonymous.mockResolvedValue(user('anon1'));
    await becomeAnonymous();
    expect(account()).toMatchObject({ id: 'anon1', anonymous: true });

    await becomeAnonymous();
    expect(fake.anonymous).toHaveBeenCalledTimes(1);
  });

  it('while the camera writes, keeps the placeholder and its files; the next try takes the same server account', async () => {
    fake.anonymous.mockResolvedValue(user('anon1'));
    await becomeAnonymous(() => false);
    expect(account()?.id).toBe('local');

    fake.session.mockResolvedValue(user('anon1'));
    await becomeAnonymous(() => true);
    expect(account()).toMatchObject({ id: 'anon1', anonymous: true });
    expect(fake.anonymous).toHaveBeenCalledTimes(1);
  });

  it('keeps the placeholder when the server can be reached but says no', async () => {
    fake.anonymous.mockResolvedValue({ data: null, error: { status: 429, message: 'Too many' } });
    await expect(becomeAnonymous()).rejects.toThrow('Too many');
    expect(account()?.id).toBe('local');
  });

  it("makes none while the server can't say whose the cookie is: a killed sign-in's session may be in it", async () => {
    fake.session.mockResolvedValue({ data: null, error: { status: 500, message: 'down' } });
    await expect(becomeAnonymous()).rejects.toThrow('down');
    expect(fake.anonymous).not.toHaveBeenCalled();
    expect(account()?.id).toBe('local');
  });

  it('takes the session the cookie already has: the app was killed after the server answered last time', async () => {
    fake.session.mockResolvedValue({
      data: { user: { id: 'anon0', name: '', isAnonymous: true } },
    });
    await becomeAnonymous();
    expect(fake.anonymous).not.toHaveBeenCalled();
    expect(account()).toMatchObject({ id: 'anon0', anonymous: true });
  });

  it('makes none when a sign-in went first in the cookie turn: it would overwrite that cookie', async () => {
    const { cookieTurn } = await import('./auth-client');
    let signedIn = () => {};
    void cookieTurn(
      () =>
        new Promise<void>((resolve) => {
          signedIn = () => {
            transact((tx) => writeAccount(tx, { id: 'ann', name: 'Ann', image: null }));
            resolve();
          };
        }),
    );
    const sharing = becomeAnonymous();
    await new Promise((resolve) => setTimeout(resolve, 0));
    signedIn();
    await sharing;
    expect(fake.session).not.toHaveBeenCalled();
    expect(fake.anonymous).not.toHaveBeenCalled();
    expect(account()?.id).toBe('ann');
  });
});
