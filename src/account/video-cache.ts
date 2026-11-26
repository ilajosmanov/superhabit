import { Directory, Paths } from 'expo-file-system';
import { clearVideoCacheAsync, setVideoCacheSizeAsync } from 'expo-video';
import { Platform } from 'react-native';

import { keepVideoCacheFresh, videoCacheStale } from './store';
import { warn } from '@/lib/log';

const CACHE_BYTES = 300 * 1024 ** 2;
const CACHE_FOLDER = Platform.select({ ios: 'expo-video-cache', default: 'ExpoVideoCache' });

export async function readyVideoCache() {
  try {
    await setVideoCacheSizeAsync(CACHE_BYTES);
    if (!videoCacheStale()) return;
    if (new Directory(Paths.cache, CACHE_FOLDER).exists) await clearVideoCacheAsync();
    keepVideoCacheFresh();
  } catch (error) {
    warn('videos', 'streamed videos not cleared, trying again at the next start', error);
  }
}
