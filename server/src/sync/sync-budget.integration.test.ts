import { createAuthClient } from 'better-auth/client';
import { afterEach, expect, it, vi } from 'vite-plus/test';

import { keepPro } from '@/account/store';
import { send, syncRound } from '@/account/sync';
import { writeAccount } from '@/storage/account';
import { db, migrateDatabase } from '@/storage/__fixtures__/database';
import { transact } from '@/storage/changes';
import { enqueue } from '@/storage/outbox';
import { outbox, streakEvents } from '@/storage/schema';
import { freeze, push } from '../__fixtures__/outbox';
import { call, env, someone } from '../__fixtures__/worker';

const phone = vi.hoisted(() => {
  const posts: Response[] = [];
  return { cookie: '', posts };
});

vi.mock('expo-constants', () => ({ default: {} }));
vi.mock('expo-network', () => ({}));
vi.mock('expo-file-system', () => ({ Paths: { document: 'documents' } }));
vi.mock('@/storage/database', () => import('@/storage/__fixtures__/database'));
vi.mock('@/account/auth-client', () => ({
  authClient: createAuthClient({
    fetchOptions: {
      customFetchImpl: async (input, init) => {
        const url = new URL(typeof input === 'string' || input instanceof URL ? input : input.url);
        const headers = new Headers(init?.headers);
        headers.set('cookie', phone.cookie);
        const response = await call(url.pathname + url.search, { ...init, headers });
        if (url.pathname === '/sync' && init?.method === 'POST') {
          phone.posts.push(response.clone());
        }
        return response;
      },
    },
  }),
}));

afterEach(() => vi.useRealTimers());

it('pulls another phone’s changes during the upload limit and sends its queued change after UTC midnight', async () => {
  const { id, cookie } = await someone();
  phone.cookie = cookie;
  const remote = freeze('2026-11-01');
  const local = freeze('2026-11-02');
  expect(await push(cookie, [remote])).toEqual({ results: [{ ok: true }] });
  await migrateDatabase();
  transact((tx) => {
    writeAccount(tx, { id, name: 'Sam Doe', image: null });
    enqueue(tx, { ...local, data: local.payload });
  });
  keepPro({ plan: 'yearly', trial: false, until: null, renews: true, manage: null });

  const evening = new Date();
  evening.setUTCHours(23, 55, 0, 0);
  const midnight = new Date(evening);
  midnight.setUTCHours(24, 0, 0, 0);
  vi.setSystemTime(evening);
  await env.DB.prepare('update sync_usage set day = ?, bytes = ? where user_id = ?')
    .bind(evening.toISOString().slice(0, 10), 10 * 1024 * 1024, id)
    .run();

  expect(await syncRound(true)).toMatchObject({ pulled: true });
  expect(db().select().from(streakEvents).all()).toMatchObject([{ id: remote.entityId }]);
  expect(db().select().from(outbox).all()).toMatchObject([{ entityId: local.entityId }]);
  expect(phone.posts.map((response) => response.status)).toEqual([429]);
  expect(phone.posts[0]?.headers.get('Retry-After')).toBe(midnight.toUTCString());

  await expect(send()).rejects.toThrow();
  expect(await syncRound(true)).toMatchObject({ pulled: true });
  expect(phone.posts).toHaveLength(1);

  vi.setSystemTime(midnight);
  expect(await syncRound(false)).toMatchObject({ pulled: false });
  expect(phone.posts.map((response) => response.status)).toEqual([429, 200]);
  expect(db().select().from(outbox).all()).toEqual([]);
  const saved = await env.DB.prepare('select id from streak_events where user_id = ? order by day')
    .bind(id)
    .all();
  expect(saved.results).toEqual([{ id: remote.entityId }, { id: local.entityId }]);
});
