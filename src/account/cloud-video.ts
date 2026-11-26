import { File, Paths } from 'expo-file-system';
import type { VideoSource } from 'expo-video';

import { cookieNow } from './auth-client';
import { SERVER_URL } from './server';
import { freshSharedVideo, takeOf, type VideoType } from '@/storage/set-files';

const CLOUD = `${SERVER_URL}/videos/`;

export const cloudUri = (setId: string, take: number, type: VideoType) =>
  `${CLOUD}${setId}/${take}.${type}`;

export const isCloud = (uri: string) => uri.startsWith(CLOUD);

export function takeNumber(uri: string) {
  if (!isCloud(uri)) return takeOf(uri)?.take ?? null;
  const take = /^(\d+)\.(mp4|mov)$/.exec(uri.slice(uri.lastIndexOf('/') + 1));
  return take ? Number(take[1]) : null;
}

export const playSource = (uri: string): VideoSource =>
  isCloud(uri) ? { uri, headers: { cookie: cookieNow() }, useCaching: true } : uri;

export class NoRoom extends Error {
  override name = 'NoRoom';
}

const NEARLY_FULL = 50 * 1024 ** 2;

export async function shareableCopy(uri: string) {
  if (!isCloud(uri)) return uri;
  const copy = freshSharedVideo(uri.endsWith('.mov') ? 'mov' : 'mp4');
  try {
    const file = await File.downloadFileAsync(uri, copy, { headers: { cookie: cookieNow() } });
    return file.uri;
  } catch (error) {
    const full = Paths.availableDiskSpace < NEARLY_FULL;
    if (copy.exists) copy.delete();
    throw full ? new NoRoom(String(error)) : error;
  }
}
