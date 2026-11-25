import { createActor, waitFor } from 'xstate';
import { expect, it, vi } from 'vite-plus/test';

import { startup } from './startup';
import { account } from '@/storage/account';
import { db } from '@/storage/__fixtures__/database';
import { settings } from '@/storage/schema';

const server = vi.hoisted(() => ({
  call: vi.fn(async () => {
    throw new TypeError('Network request failed');
  }),
}));
vi.mock('expo-video', () => ({
  setVideoCacheSizeAsync: async () => {},
  clearVideoCacheAsync: async () => {},
}));
vi.mock('expo', () => ({ uuid: { v4: () => crypto.randomUUID() } }));
vi.mock('expo-constants', () => ({ default: {} }));
vi.mock('@/account/auth-client', () => ({
  authClient: { $fetch: server.call, getSession: server.call, getCookie: async () => '' },
  cookieTurn: <T>(job: () => Promise<T>) => job(),
  TIMEOUT_MS: 20_000,
}));
vi.mock('@/storage/database', async () => {
  const fixture = await import('@/storage/__fixtures__/database');
  const migrateDatabase = async () => {
    await fixture.migrateDatabase();
    fixture.db().delete(settings).run();
  };
  return { ...fixture, migrateDatabase };
});
vi.mock('@/challenges/library', () => ({ seed: () => {} }));
vi.mock('@/streak/store', () => ({ keepFreezes: () => {} }));
vi.mock('@/account/purchases', async () => {
  const { fromCallback } = await import('xstate');
  return { keepPurchases: fromCallback(() => {}) };
});
vi.mock('./keep-synced', async () => {
  const { fromCallback } = await import('xstate');
  return { keepSynced: fromCallback(() => {}) };
});
vi.mock('@/workout/store', () => ({
  deleteOrphanVideos: () => {},
  deleteOldVideos: () => {},
  findOpenWorkout: () => null,
}));
vi.mock('@/workout/recovery', async () => {
  const { setup } = await import('xstate');
  return { recovery: setup({}).createMachine({}) };
});
vi.mock('react-native-nitro-google-signin', () => ({}));
vi.mock('expo-network', () => ({}));
vi.mock('expo-file-system', () => ({
  Paths: { cache: 'caches' },
  Directory: class {
    exists = false;
  },
}));
vi.mock('expo-splash-screen', () => ({ hide: () => {} }));
vi.mock('react-native', () => ({
  AppState: { addEventListener: () => ({ remove: () => {} }) },
  Platform: { select: (options: { default: string }) => options.default },
}));

it('opens Home on a first launch offline, as the local placeholder, asking the server nothing', async () => {
  const actor = createActor(startup).start();
  await waitFor(actor, (s) => s.matches('reading'));
  actor.send({ type: 'dataReady' });
  expect(actor.getSnapshot().matches('ready')).toBe(true);
  await new Promise((resolve) => setTimeout(resolve, 10));
  expect(account()).toMatchObject({ id: 'local', anonymous: true });
  expect(db().select({ key: settings.key }).from(settings).all()).toEqual([
    { key: 'account' },
    { key: 'install' },
  ]);
  expect(server.call).not.toHaveBeenCalled();
  actor.stop();
});
