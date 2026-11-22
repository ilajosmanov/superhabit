import { beforeEach, describe, expect, it, vi } from 'vite-plus/test';

import { forgetVideoBackup, videoCacheStale } from './store';
import { readyVideoCache } from './video-cache';
import { migrateDatabase } from '@/storage/__fixtures__/database';
import { clearDatabase } from '@/storage/clear';
import { db as database } from '@/storage/database';

const cache = vi.hoisted(() => ({
  size: vi.fn(async (_bytes: number) => {}),
  clear: vi.fn(async () => {}),
}));
vi.mock('expo-video', () => ({
  setVideoCacheSizeAsync: cache.size,
  clearVideoCacheAsync: cache.clear,
}));
vi.mock('@/storage/database', () => import('@/storage/__fixtures__/database'));
vi.mock('expo-file-system', () => ({ Paths: { document: 'documents' } }));

beforeEach(async () => {
  await migrateDatabase();
  database().transaction((tx) => clearDatabase(tx));
  cache.size.mockClear();
  cache.clear.mockReset();
});

describe('videos streamed from the cloud', () => {
  it('keeps at most 300 MB, cleared once at the start after the account’s data went', async () => {
    await readyVideoCache();
    expect(cache.size).toHaveBeenCalledWith(300 * 1024 ** 2);
    expect(cache.clear).not.toHaveBeenCalled();

    database().transaction((tx) => forgetVideoBackup(tx));
    await readyVideoCache();
    expect(cache.clear).toHaveBeenCalledTimes(1);
    expect(videoCacheStale()).toBe(false);
    await readyVideoCache();
    expect(cache.clear).toHaveBeenCalledTimes(1);
  });

  it('clears them at the next start when a player was still open', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    database().transaction((tx) => forgetVideoBackup(tx));
    cache.clear.mockRejectedValueOnce(new Error('a VideoPlayer still exists'));
    await readyVideoCache();
    expect(videoCacheStale()).toBe(true);

    await readyVideoCache();
    expect(cache.clear).toHaveBeenCalledTimes(2);
    expect(videoCacheStale()).toBe(false);
  });
});
