import { clearVideoCacheAsync, setVideoCacheSizeAsync } from 'expo-video';

import { keepVideoCacheFresh, videoCacheStale } from './store';

const CACHE_BYTES = 300 * 1024 ** 2;

export async function readyVideoCache() {
  try {
    await setVideoCacheSizeAsync(CACHE_BYTES);
    if (!videoCacheStale()) return;
    await clearVideoCacheAsync();
    keepVideoCacheFresh();
  } catch (error) {
    console.warn('[videos] streamed videos not cleared, trying again at the next start', error);
  }
}
