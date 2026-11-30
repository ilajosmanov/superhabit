import { addNetworkStateListener } from 'expo-network';
import { addDatabaseChangeListener } from 'expo-sqlite';
import { AppState } from 'react-native';
import { testLab } from 'reprepgo-test-lab';
import { assign, fromCallback, fromPromise, raise, setup } from 'xstate';

import { adsOnWhereNotAsked } from '@/account/ads';
import { becomeAnonymous } from '@/account/anonymous';
import { sharingNow } from '@/account/consent';
import { askStoreAgain } from '@/account/purchases';
import { isPaid, videoBackup } from '@/account/store';
import { shareTraces } from '@/account/share-traces';
import { syncRound } from '@/account/sync';
import {
  backedUp,
  backingUp,
  backUpVideo,
  hearVideosDeleteOn,
  keepsOldVideo,
} from '@/account/video-backup';
import { readOverview } from '@/arenas/server';
import { everyMinute } from '@/components/today';
import { startOver } from './start-over';
import { account, LOCAL_ID } from '@/storage/account';
import { roomToFilm, writingVideo } from '@/storage/set-files';
import { today, utcDay } from '@/lib/day';
import { deleteOldVideos, findOpenWorkout, freeUpSpace, setIsSynced } from '@/workout/store';
import { warn } from '@/lib/log';

const FIRST_RETRY_MS = 5_000;
const LAST_RETRY_MS = 5 * 60_000;

type Kick = { type: 'kick'; pull: boolean } | { type: 'synced' };

const who = () => {
  const kept = account();
  const backup = videoBackup();
  return `${kept?.id}:${kept?.signedOut}:${sharingNow()}:${isPaid()}:${backup.on}:${backup.mobileData}`;
};

const listen = fromCallback(({ sendBack }) => {
  let was = who();
  const foreground = AppState.addEventListener('change', (state) => {
    if (state === 'active') sendBack({ type: 'kick', pull: true });
  });
  const network = addNetworkStateListener(({ isInternetReachable }) => {
    if (isInternetReachable) sendBack({ type: 'kick', pull: true });
  });
  const queued = addDatabaseChangeListener(({ tableName }) => {
    if (tableName === 'outbox') sendBack({ type: 'kick', pull: false });
    if (tableName !== 'settings' || who() === was) return;
    was = who();
    sendBack({ type: 'kick', pull: true });
  });
  let days = `${today()}:${utcDay()}`;
  const ticking = everyMinute((at) => {
    const now = new Date(at);
    const next = `${today(now)}:${utcDay(now)}`;
    if (next === days) return;
    days = next;
    sendBack({ type: 'kick', pull: true });
  });
  return () => {
    foreground.remove();
    network.remove();
    queued.remove();
    ticking();
  };
});

const round = fromPromise<boolean, boolean>(async ({ input: pull, signal }) => {
  await startOver();
  if (signal.aborted) return false;
  if (!testLab) await becomeAnonymous(() => !findOpenWorkout() && !writingVideo());
  if (signal.aborted) return false;
  const { refusedIn, pulled } = await syncRound(pull);
  if (refusedIn && !signal.aborted)
    void askStoreAgain(refusedIn).catch((error: unknown) =>
      warn('sync', 'Pro not asked again', error),
    );
  if (signal.aborted) return false;
  if (pulled) {
    deleteOldVideos(today(), keepsOldVideo(true));
    freeUpSpace(backedUp());
  }
  const kept = account();
  if (pull && kept && kept.id !== LOCAL_ID && !kept.signedOut) {
    await adsOnWhereNotAsked().catch((error: unknown) => warn('ads', 'not turned on', error));
    if (signal.aborted) return false;
  }
  if (pull && kept && !kept.anonymous && !kept.signedOut) {
    await readOverview().catch((error: unknown) => warn('sync', 'arenas not read', error));
    if (signal.aborted) return false;
  }
  await shareTraces(setIsSynced);
  if (signal.aborted) return false;
  if (pull) await hearVideosDeleteOn();
  return !pull && !roomToFilm() && backingUp();
});

const upload = fromPromise<boolean>(({ signal }) => backUpVideo(setIsSynced, signal));

const backoff = (wait: number) => Math.min(Math.max(wait * 2, FIRST_RETRY_MS), LAST_RETRY_MS);

export const keepSynced = setup<
  {
    pull: boolean;
    pulling: boolean;
    again: boolean;
    wait: number;
    uploadAgain: boolean;
    uploadWait: number;
  },
  Kick,
  { listen: typeof listen; round: typeof round; upload: typeof upload },
  {},
  { want: undefined; failed: undefined },
  {},
  'retry' | 'uploadRetry'
>({
  actors: { listen, round, upload },
  actions: {
    want: assign({
      pull: ({ context, event }) => context.pull || (event.type === 'kick' && event.pull),
    }),
    failed: assign(({ context }) => ({
      pull: context.pull || context.pulling,
      wait: backoff(context.wait),
    })),
  },
  delays: {
    retry: ({ context }) => context.wait,
    uploadRetry: ({ context }) => context.uploadWait,
  },
}).createMachine({
  context: { pull: true, pulling: false, again: false, wait: 0, uploadAgain: false, uploadWait: 0 },
  invoke: { src: 'listen' },
  type: 'parallel',
  states: {
    sync: {
      initial: 'running',
      states: {
        idle: { on: { kick: { target: 'soon', actions: 'want' } } },
        soon: {
          after: { 1_000: 'running' },
          on: { kick: { target: 'soon', reenter: true, actions: 'want' } },
        },
        running: {
          entry: assign(({ context }) => ({ pulling: context.pull, pull: false, again: false })),
          invoke: {
            src: 'round',
            input: ({ context }) => context.pulling,
            onDone: [
              {
                guard: ({ context, event }) => context.again || event.output,
                target: 'soon',
                actions: [
                  assign({ wait: 0, pull: ({ context, event }) => context.pull || event.output }),
                  raise({ type: 'synced' }),
                ],
              },
              { target: 'idle', actions: [assign({ wait: 0 }), raise({ type: 'synced' })] },
            ],
            onError: [
              {
                guard: ({ context }) => context.again,
                target: 'soon',
                actions: ['failed', ({ event }) => warn('sync', 'round failed', event.error)],
              },
              {
                target: 'backingOff',
                actions: [
                  'failed',
                  ({ context, event }) =>
                    warn('sync', 'round failed, trying again', event.error, {
                      wait_ms: context.wait,
                    }),
                ],
              },
            ],
          },
          on: { kick: { actions: [assign({ again: true }), 'want'] } },
        },
        backingOff: {
          after: { retry: 'running' },
          on: { kick: { target: 'soon', actions: 'want' } },
        },
      },
    },
    backup: {
      initial: 'idle',
      states: {
        idle: { on: { synced: 'uploading' } },
        uploading: {
          entry: assign({ uploadAgain: false }),
          invoke: {
            src: 'upload',
            onDone: [
              {
                guard: ({ context, event }) => context.uploadAgain || event.output,
                target: 'uploading',
                reenter: true,
                actions: assign({ uploadWait: 0 }),
              },
              { target: 'idle', actions: assign({ uploadWait: 0 }) },
            ],
            onError: {
              target: 'resting',
              actions: [
                assign({ uploadWait: ({ context }) => backoff(context.uploadWait) }),
                ({ event }) => warn('backup', 'upload failed', event.error),
              ],
            },
          },
          on: {
            synced: { actions: assign({ uploadAgain: true }) },
            kick: { guard: () => !backingUp(), target: 'idle' },
          },
        },
        resting: {
          after: { uploadRetry: 'uploading' },
          on: { synced: 'uploading' },
        },
      },
    },
  },
});
