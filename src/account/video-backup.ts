import { addNetworkStateListener, getNetworkStateAsync, NetworkStateType } from 'expo-network';
import { assign, fromPromise, setup } from 'xstate';

import { call, Refused, thrown, whyCallFailed, type CallFailure } from './call';
import {
  cloudVideoRows,
  forgetCloudVideos,
  isPaid,
  keepCloudVideo,
  keepVideoBackup,
  keepVideosDeleteOn,
  takeKey,
  videoBackup,
  videosDeleteOn,
} from './store';
import { syncTurn } from './sync';
import { account, LOCAL_ID } from '@/storage/account';
import { finishedVideos } from '@/storage/set-files';
import type { File } from 'expo-file-system';

const owner = () => {
  const kept = account();
  return kept && !kept.signedOut && kept.id !== LOCAL_ID ? kept.id : null;
};

const inCloud = () => new Set(cloudVideoRows().map((row) => takeKey(row.setId, row.take)));

export function phoneOnlyVideos() {
  const cloud = inCloud();
  return finishedVideos().filter(({ setId, take }) => !cloud.has(takeKey(setId, take))).length;
}

export const backingUp = () => owner() !== null && isPaid() && videoBackup().on;

const refused = new Set<string>();
const MAX_UPLOAD_BYTES = 300 * 1024 ** 2;
const uploadable = (file: File) => file.size > 0 && file.size <= MAX_UPLOAD_BYTES;

function waiting(synced: (setId: string) => boolean) {
  const cloud = inCloud();
  return finishedVideos()
    .filter((video) => {
      const key = takeKey(video.setId, video.take);
      return !cloud.has(key) && !refused.has(key) && uploadable(video.file) && synced(video.setId);
    })
    .map((video) => ({ ...video, at: video.file.info().modificationTime ?? 0 }))
    .sort((a, b) => a.at - b.at);
}

const unmetered = (type: NetworkStateType | undefined) =>
  type === NetworkStateType.WIFI || type === NetworkStateType.ETHERNET;

async function networkAllows(mobileData: boolean) {
  const { type, isInternetReachable } = await getNetworkStateAsync();
  return isInternetReachable !== false && (mobileData || unmetered(type));
}

async function upload(file: File, url: string, signal?: AbortSignal) {
  const { mobileData } = videoBackup();
  if (signal?.aborted || !(await networkAllows(mobileData))) return false;
  const task = file.createUploadTask(url, { httpMethod: 'PUT', signal });
  const network = addNetworkStateListener(({ type }) => {
    if (!mobileData && !unmetered(type)) task.cancel();
  });
  try {
    const { status, body } = await task.uploadAsync();
    if (status < 200 || status >= 300) throw new Error(`video upload: ${status} ${body}`);
    return !signal?.aborted;
  } finally {
    network.remove();
  }
}

const refusedFor = (error: unknown, ...statuses: number[]) =>
  error instanceof Refused && statuses.includes(error.status);

// shortcut: uploads only while the app runs, one take at a time, starts a cut-off take over, and tries a take
// refused as not synced again only after a restart; use the platform's background upload sessions if backups
// lag behind on real phones.
export async function backUpVideo(
  synced: (setId: string) => boolean,
  signal?: AbortSignal,
): Promise<boolean> {
  const id = owner();
  if (!id || !backingUp()) return false;
  const [next, ...rest] = waiting(synced);
  if (!next || !(await networkAllows(videoBackup().mobileData))) return false;
  const key = takeKey(next.setId, next.take);
  const path = `/videos/${next.setId}/${next.take}.${next.type}`;
  const skip = (error: unknown) => {
    if (refusedFor(error, 400, 409, 413)) refused.add(key);
    if (refusedFor(error, 400, 402, 403, 409, 413)) return null;
    throw error;
  };
  const moveOn = () => refused.has(key) && rest.length > 0;
  const link = await syncTurn(async () => {
    if (account()?.id !== id) return null;
    return call<{ url: string }>(`${path}/upload?size=${next.file.size}`, {
      method: 'POST',
    }).catch(skip);
  });
  if (!link) return moveOn();
  if (!(await upload(next.file, link.url, signal))) return false;
  return syncTurn(async () => {
    if (account()?.id !== id) return false;
    const kept = await call(path, { method: 'PUT' }).then(() => true, skip);
    if (!kept) return moveOn();
    if (account()?.id !== id) return false;
    keepCloudVideo({ setId: next.setId, take: next.take, type: next.type });
    return rest.length > 0;
  });
}

export async function hearVideosDeleteOn() {
  if (isPaid()) {
    if (videosDeleteOn() !== null) keepVideosDeleteOn(null);
    return;
  }
  const id = owner();
  if (!id || cloudVideoRows().length === 0) return;
  await syncTurn(async () => {
    const answer = await call<{ videosDeleteOn: number | null; cloudVideos: number }>('/me');
    if (!answer || account()?.id !== id) return;
    if (answer.cloudVideos === 0) forgetCloudVideos();
    else if (answer.videosDeleteOn !== videosDeleteOn()) keepVideosDeleteOn(answer.videosDeleteOn);
  });
}

export function keepsOldVideo(pulled: boolean) {
  const waits = isPaid() && videoBackup().on;
  const signedOut = account()?.signedOut === true;
  const cloud = inCloud();
  return (setId: string, take: number, file: File, refused: boolean) =>
    cloud.has(takeKey(setId, take)) ? signedOut || !pulled : waits && !refused && uploadable(file);
}

export function backedUp() {
  const trusted = owner() !== null && isPaid();
  const cloud = inCloud();
  return (setId: string, take: number) => trusted && cloud.has(takeKey(setId, take));
}

export function deleteCloudVideos(id: string | null) {
  if (!id) return Promise.resolve();
  return syncTurn(async () => {
    if (account()?.id !== id || account()?.signedOut) return;
    await call('/videos', { method: 'DELETE' });
    if (account()?.id !== id) return;
    keepVideoBackup({ ...videoBackup(), on: false });
    forgetCloudVideos();
  });
}

const dropping = fromPromise<void, string | null>(({ input }) => deleteCloudVideos(input));

export const backups = setup<
  { error: CallFailure | null; owner: string | null },
  { type: 'ask' } | { type: 'delete' } | { type: 'cancel' },
  { dropping: typeof dropping; whyCallFailed: typeof whyCallFailed }
>({ actors: { dropping, whyCallFailed } }).createMachine({
  context: { error: null, owner: null },
  initial: 'idle',
  states: {
    idle: {
      on: { ask: { target: 'asking', actions: assign({ error: null, owner: () => owner() }) } },
    },
    asking: { on: { delete: 'deleting', cancel: 'idle' } },
    deleting: {
      invoke: {
        src: 'dropping',
        input: ({ context }) => context.owner,
        onDone: 'idle',
        onError: 'failed',
      },
    },
    failed: {
      invoke: {
        src: 'whyCallFailed',
        input: thrown,
        onDone: { target: 'asking', actions: assign({ error: ({ event }) => event.output }) },
      },
    },
  },
});
