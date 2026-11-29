import { Directory, File, Paths } from 'expo-file-system';

import { userId } from './account';
import { keepOutOfBackup } from './backup';
import { warn } from '@/lib/log';

const accountFolder = () => new Directory(Paths.document, userId());
const traces = () => new Directory(accountFolder(), 'traces');

export function makeFolder(folder: Directory) {
  folder.create({ intermediates: true, idempotent: true });
  keepOutOfBackup(accountFolder());
}
export const traceFolder = (answer: 'unasked' | 'pending' | 'private') =>
  new Directory(traces(), answer);
export const sentFolder = () => new Directory(traces(), 'sent');
export const unreadFolder = () => new Directory(traces(), 'unread');
const recordedFolders = () => [
  traceFolder('unasked'),
  traceFolder('pending'),
  traceFolder('private'),
];

export async function settleUnasked(answer: boolean | null) {
  if (answer === null) return;
  const unasked = traceFolder('unasked');
  if (!unasked.exists) return;
  const to = traceFolder(answer ? 'pending' : 'private');
  makeFolder(to);
  for (const { name } of unasked.list())
    if (name.endsWith('.sht')) await new File(unasked, name).move(to, { overwrite: true });
}
export function unaskedTraces() {
  const unasked = traceFolder('unasked');
  return unasked.exists && unasked.list().length > 0;
}
const videoFolder = () => new Directory(accountFolder(), 'videos');

const LOW_SPACE = 1024 ** 3;
export const roomToFilm = () => Paths.availableDiskSpace >= LOW_SPACE;
export const traceTemp = (setId: string, folder: Directory) => new File(folder, `${setId}.sht.tmp`);
export type VideoType = 'mp4' | 'mov';
const VIDEO_TYPE: VideoType = process.env.EXPO_OS === 'ios' ? 'mov' : 'mp4';
const videoPath = (setId: string, take: number) =>
  new File(videoFolder(), `${setId}-${take}.${VIDEO_TYPE}`);

const writingVideos = new Map<string, Set<object>>();
const videoListeners = new Set<() => void>();
let listed: { accountId: string; videos: ReadonlyMap<string, readonly string[]> } | null = null;

export function subscribeVideos(listener: () => void) {
  videoListeners.add(listener);
  return () => {
    videoListeners.delete(listener);
  };
}

function videosChanged() {
  listed = null;
  for (const listener of videoListeners) listener();
}

export function reserveVideo(setId: string, take: number) {
  const directory = videoFolder();
  makeFolder(directory);
  const file = videoPath(setId, take);
  const token = {};
  const first = !writingVideos.has(setId);
  const pending = writingVideos.get(setId) ?? new Set();
  writingVideos.set(setId, pending);
  pending.add(token);
  if (first && listed?.videos.has(setId)) videosChanged();
  return {
    file,
    release() {
      if (!pending.delete(token)) return;
      if (pending.size === 0) {
        writingVideos.delete(setId);
        videosChanged();
      }
    },
  };
}

const SHARED_FOR = 24 * 60 * 60 * 1000;
const sharedFolder = () => new Directory(Paths.cache, 'shared');

export function freshSharedSticker(now = Date.now()) {
  const folder = sharedFolder();
  folder.create({ intermediates: true, idempotent: true });
  return new File(folder, `reprepgo-${now}.png`);
}

export function freshSharedVideo(type: VideoType, now = Date.now()) {
  const folder = sharedFolder();
  folder.create({ intermediates: true, idempotent: true });
  return new File(folder, `reprepgo-${now}.${type}`);
}

export function sweepSharedClips(now = Date.now()) {
  const folder = sharedFolder();
  if (!folder.exists) return;
  for (const old of folder.list())
    if (
      old instanceof File &&
      Number(/(\d+)\.(?:mp4|mov|png)$/.exec(old.name)?.[1]) < now - SHARED_FOR
    )
      remove(old);
}

function remove(file: File) {
  try {
    if (!file.exists) return false;
    file.delete();
    return true;
  } catch (error) {
    warn('camcorder', 'could not delete a recording', error);
    return false;
  }
}

export function removeVideo(file: File) {
  if (remove(file)) videosChanged();
}

export function removeVideos(files: readonly File[], enough = () => false) {
  let removed = false;
  for (const file of files) {
    if (enough()) break;
    removed = remove(file) || removed;
  }
  if (removed) videosChanged();
}

const VIDEO_NAME = /^(.*)-(\d+)\.(mp4|mov)$/;

export function takeOf(uri: string) {
  const match = VIDEO_NAME.exec(uri.slice(uri.lastIndexOf('/') + 1));
  return match ? { setId: match[1], take: Number(match[2]) } : null;
}

export function listVideos() {
  const directory = videoFolder();
  try {
    if (!directory.exists) return [];
    return directory.list().flatMap(({ name }) => {
      const match = VIDEO_NAME.exec(name);
      return match
        ? [
            {
              setId: match[1],
              take: Number(match[2]),
              type: match[3] === 'mov' ? ('mov' as const) : ('mp4' as const),
              file: new File(directory, name),
            },
          ]
        : [];
    });
  } catch (error) {
    warn('videos', 'could not list videos', error);
    return [];
  }
}

export const writingVideo = () => writingVideos.size > 0;

export const finishedVideos = () => listVideos().filter(({ setId }) => !writingVideos.has(setId));

export function videoIndex(): ReadonlyMap<string, readonly string[]> {
  const videos = new Map<string, string[]>();
  const found = finishedVideos().sort((a, b) => a.take - b.take);
  for (const { setId, file } of found) {
    const takes = videos.get(setId) ?? [];
    takes.push(file.uri);
    videos.set(setId, takes);
  }
  return videos;
}

export function deleteVideos(setIds: readonly string[]) {
  if (setIds.length === 0) return;
  const ids = new Set(setIds);
  const gone = listVideos().filter(({ setId, file }) => ids.has(setId) && remove(file));
  if (gone.length > 0) videosChanged();
}

export function sharedVideos(accountId: string) {
  if (listed?.accountId !== accountId) listed = { accountId, videos: videoIndex() };
  return listed.videos;
}

async function mergeFolder(from: Directory, to: Directory) {
  to.create({ intermediates: true, idempotent: true });
  for (const entry of from.list()) {
    if (entry instanceof Directory) await mergeFolder(entry, new Directory(to, entry.name));
    else await entry.move(to, { overwrite: true });
  }
  from.delete();
}

export async function moveAccountFiles(from: string, to: string) {
  const [source, target] = [new Directory(Paths.document, from), new Directory(Paths.document, to)];
  if (!source.exists) return;
  if (target.exists) await mergeFolder(source, target);
  else source.rename(to);
  videosChanged();
}

export function deleteAccountFiles(accountId: string) {
  const folder = new Directory(Paths.document, accountId);
  if (folder.exists) {
    folder.delete();
    videosChanged();
  }
}

const traceFolders = () => [...recordedFolders(), sentFolder(), unreadFolder()];

export function deleteTraces(setIds: readonly string[]) {
  for (const setId of setIds) {
    for (const folder of traceFolders()) {
      const file = new File(folder, `${setId}.sht`);
      if (file.exists) file.delete();
      const temp = traceTemp(setId, folder);
      if (temp.exists) temp.delete();
    }
  }
}

export function traceOf(setId: string) {
  for (const folder of traceFolders()) {
    const file = new File(folder, `${setId}.sht`);
    if (file.exists) return file;
  }
  return null;
}

export function sweepTraceTemps(writing: ReadonlyMap<string, unknown>) {
  try {
    for (const folder of recordedFolders()) {
      if (!folder.exists) continue;
      // shortcut: lists the whole folder at every recorder start; move to app start if it grows large.
      for (const file of folder.list())
        if (file.name.endsWith('.sht.tmp') && !writing.has(file.name.slice(0, -8)))
          new File(folder, file.name).delete();
    }
  } catch (error) {
    warn('recorder', 'could not sweep temporary files', error);
  }
}
