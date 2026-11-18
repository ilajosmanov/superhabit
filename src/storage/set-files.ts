import { Directory, File, Paths } from 'expo-file-system';

import { userId } from './account';
import { keepOutOfBackup } from './backup';

// Only videos and traces live here; the database is elsewhere.
const accountFolder = () => new Directory(Paths.document, userId());
const traces = () => new Directory(accountFolder(), 'traces');

/** Makes a folder for the account's videos or traces, keeping the account's folder out of cloud backup. */
export function makeFolder(folder: Directory) {
  folder.create({ intermediates: true, idempotent: true });
  keepOutOfBackup(accountFolder());
}
/**
 * Where a set's trace is written, by your answer for the current policy when the set started: `unasked/`
 * waits for one, `pending/` waits to be shared (and moves to `sent/`), `private/` never leaves the phone.
 */
export const traceFolder = (answer: 'unasked' | 'pending' | 'private') =>
  new Directory(traces(), answer);
export const sentFolder = () => new Directory(traces(), 'sent');
/** Files the server couldn't read: kept here, never offered again. */
export const unreadFolder = () => new Directory(traces(), 'unread');
/** The folders the recorder writes into. */
const recordedFolders = () => [
  traceFolder('unasked'),
  traceFolder('pending'),
  traceFolder('private'),
];

/**
 * Once you answer for the current policy (`answerNow`), the traces recorded before it go where the answer
 * says: a yes covers them (`pending/`), a no keeps them here (`private/`). `private/` itself never moves.
 * Nothing to do without an answer, so it is safe at launch, finishing moves a kill cut short. Throws on
 * the first move that fails; what moved stays moved.
 */
export async function settleUnasked(answer: boolean | null) {
  if (answer === null) return;
  const unasked = traceFolder('unasked');
  if (!unasked.exists) return;
  const to = traceFolder(answer ? 'pending' : 'private');
  makeFolder(to);
  for (const { name } of unasked.list())
    // A write still in flight (`.sht.tmp`) settles itself once it lands (`writeTrace`).
    if (name.endsWith('.sht')) await new File(unasked, name).move(to, { overwrite: true });
}
/** Whether a trace waits in `unasked/` (one still being written counts: it lands there). */
export function unaskedTraces() {
  const unasked = traceFolder('unasked');
  return unasked.exists && unasked.list().length > 0;
}
const videoFolder = () => new Directory(accountFolder(), 'videos');

/** Under this much free space a set is counted without filming, so the phone stays usable. */
const LOW_SPACE = 1024 ** 3;
export const roomToFilm = () => Paths.availableDiskSpace >= LOW_SPACE;
export const traceTemp = (setId: string, folder: Directory) => new File(folder, `${setId}.sht.tmp`);
// iOS films QuickTime (AVCaptureMovieFileOutput), Android MP4: the name says which, for players and share targets.
const VIDEO_TYPE = process.env.EXPO_OS === 'ios' ? 'mov' : 'mp4';
const videoPath = (setId: string, take: number) =>
  new File(videoFolder(), `${setId}-${take}.${VIDEO_TYPE}`);

// File availability only: the capture owner keeps the native jobs and decides when to release them.
const writingVideos = new Map<string, Set<object>>();
const videoListeners = new Set<() => void>();
/** The folder as last listed, until a video is finalized or deleted (no database row changes then). */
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

/** Reserves a file until native has finalized it; a set with a reserved file isn't playable yet. */
export function reserveVideo(setId: string, take: number) {
  const directory = videoFolder();
  makeFolder(directory);
  const file = videoPath(setId, take);
  const token = {};
  const first = !writingVideos.has(setId);
  const pending = writingVideos.get(setId) ?? new Set();
  writingVideos.set(setId, pending);
  pending.add(token);
  // Hiding a set matters only if it was listed as playable (a retake).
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

/** Clips made to share stay a day: some apps read a shared file only when they send it (a mail draft). */
const SHARED_FOR = 24 * 60 * 60 * 1000;
const sharedFolder = () => new Directory(Paths.cache, 'shared');

/**
 * A new file for a clip made to share, in the cache, named by when it was made. A new name each time,
 * because a cancelled make can still be writing for a moment.
 */
export function freshSharedClip(now = Date.now()) {
  const folder = sharedFolder();
  folder.create({ intermediates: true, idempotent: true });
  // The share sheet and the receiving app show this name.
  return new File(folder, `reprepgo-${now}.mp4`);
}

/** A new file for a stats card sent with a clip as Instagram's sticker, named like the clips. */
export function freshSharedSticker(now = Date.now()) {
  const folder = sharedFolder();
  folder.create({ intermediates: true, idempotent: true });
  return new File(folder, `reprepgo-${now}.png`);
}

/** Deletes the clips and stickers made to share over a day ago, cancelled makes' leftovers included. */
export function sweepSharedClips(now = Date.now()) {
  const folder = sharedFolder();
  if (!folder.exists) return;
  for (const old of folder.list())
    if (old instanceof File && Number(/(\d+)\.(?:mp4|png)$/.exec(old.name)?.[1]) < now - SHARED_FOR)
      remove(old);
}

/** Deletes one file; false when it wasn't there or couldn't be deleted. Tells nobody. */
function remove(file: File) {
  try {
    if (!file.exists) return false;
    file.delete();
    return true;
  } catch (error) {
    console.warn('[camcorder] could not delete a recording', error);
    return false;
  }
}

export function removeVideo(file: File) {
  if (remove(file)) videosChanged();
}

const VIDEO_NAME = /^(.*)-(\d+)\.(?:mp4|mov)$/;

/** Which set and take a video file is, by its name (`<setId>-<take>.mp4`); null for any other file. */
export function takeOf(uri: string) {
  const match = VIDEO_NAME.exec(uri.slice(uri.lastIndexOf('/') + 1));
  return match ? { setId: match[1], take: Number(match[2]) } : null;
}

/** The videos folder's `<setId>-<take>.mp4` (`.mov` on iOS) files; none when it can't be read. */
export function listVideos() {
  const directory = videoFolder();
  try {
    if (!directory.exists) return [];
    return directory.list().flatMap(({ name }) => {
      const match = VIDEO_NAME.exec(name);
      return match
        ? [{ setId: match[1], take: Number(match[2]), file: new File(directory, name) }]
        : [];
    });
  } catch (error) {
    // Best effort: a folder that can't be read must not stop the app from opening or a page from showing.
    console.warn('[videos] could not list videos', error);
    return [];
  }
}

/** All playable videos in take order. Pending sets stay hidden until their last native write releases. */
export function videoIndex(): ReadonlyMap<string, readonly string[]> {
  const videos = new Map<string, string[]>();
  const found = listVideos()
    .filter(({ setId }) => !writingVideos.has(setId))
    .sort((a, b) => a.take - b.take);
  for (const { setId, file } of found) {
    const takes = videos.get(setId) ?? [];
    takes.push(file.uri);
    videos.set(setId, takes);
  }
  return videos;
}

/** One failed video delete leaves the rest attempted. */
export function deleteVideos(setIds: readonly string[]) {
  if (setIds.length === 0) return;
  const ids = new Set(setIds);
  // Told once for the lot: each telling makes the shared index list the folder again.
  const gone = listVideos().filter(({ setId, file }) => ids.has(setId) && remove(file));
  if (gone.length > 0) videosChanged();
}

/**
 * `videoIndex()` for the kept account (`accountId`), listed once and shared until a video changes or
 * the account does. The same map comes back while nothing changed, so it works as an external store's
 * snapshot.
 */
export function sharedVideos(accountId: string) {
  if (listed?.accountId !== accountId) listed = { accountId, videos: videoIndex() };
  return listed.videos;
}

/** Moves the files in `from` into `to`, folder by folder, then drops `from`. */
async function mergeFolder(from: Directory, to: Directory) {
  to.create({ intermediates: true, idempotent: true });
  for (const entry of from.list()) {
    if (entry instanceof Directory) await mergeFolder(entry, new Directory(to, entry.name));
    // Ids are UUIDs: the same name is the same set's file.
    else await entry.move(to, { overwrite: true });
  }
  from.delete();
}

/**
 * An account's videos and traces become another's: `documents/<from>/` is renamed to `documents/<to>/`, or
 * merged into it when it is there already (the account signing in again). Safe to run again after a kill.
 */
export async function moveAccountFiles(from: string, to: string) {
  const [source, target] = [new Directory(Paths.document, from), new Directory(Paths.document, to)];
  if (!source.exists) return;
  if (target.exists) await mergeFolder(source, target);
  else source.rename(to);
  videosChanged();
}

/** Delete an account's videos and traces together, before its database identity is cleared. */
export function deleteAccountFiles(accountId: string) {
  const folder = new Directory(Paths.document, accountId);
  if (folder.exists) {
    folder.delete();
    videosChanged();
  }
}

/** Discard removes every final and temporary copy, including pending uploads. */
export function deleteTraces(setIds: readonly string[]) {
  for (const setId of setIds) {
    for (const folder of [...recordedFolders(), sentFolder(), unreadFolder()]) {
      const file = new File(folder, `${setId}.sht`);
      if (file.exists) file.delete();
      const temp = traceTemp(setId, folder);
      if (temp.exists) temp.delete();
    }
  }
}

/** A set's finished trace, in whichever folder it is now; null when it has none (not kept, or deleted). */
export function traceOf(setId: string) {
  for (const folder of [...recordedFolders(), sentFolder(), unreadFolder()]) {
    const file = new File(folder, `${setId}.sht`);
    if (file.exists) return file;
  }
  return null;
}

/** Sweep temporary files, leaving the caller's in-flight writes alone. */
export function sweepTraceTemps(writing: ReadonlyMap<string, unknown>) {
  try {
    for (const folder of recordedFolders()) {
      if (!folder.exists) continue;
      // A crash between write and rename leaves a temporary file with no reader.
      // shortcut: lists the whole folder at every recorder start; move to app start if it grows large.
      for (const file of folder.list())
        if (file.name.endsWith('.sht.tmp') && !writing.has(file.name.slice(0, -8)))
          new File(folder, file.name).delete();
    }
  } catch (error) {
    console.warn('[recorder] could not sweep temporary files', error);
  }
}
