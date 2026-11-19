import { addNetworkStateListener } from 'expo-network';
import { addDatabaseChangeListener } from 'expo-sqlite';
import { AppState } from 'react-native';
import { assign, fromCallback, fromPromise, setup } from 'xstate';

import { sharingNow } from '@/account/consent';
import { askStoreAgain } from '@/account/purchases';
import { isPaid } from '@/account/store';
import { shareTraces } from '@/account/share-traces';
import { syncRound } from '@/account/sync';
import { startOver } from './start-over';
import { account } from '@/storage/account';
import { setIsSynced } from '@/workout/store';

const FIRST_RETRY_MS = 5_000;
const LAST_RETRY_MS = 5 * 60_000;

type Kick = { type: 'kick'; pull: boolean };

const who = () => {
  const kept = account();
  return `${kept?.id}:${kept?.signedOut}:${sharingNow()}:${isPaid()}`;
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
  return () => {
    foreground.remove();
    network.remove();
    queued.remove();
  };
});

const round = fromPromise<void, boolean>(async ({ input: pull, signal }) => {
  await startOver();
  if (signal.aborted) return;
  const { refusedIn } = await syncRound(pull);
  if (refusedIn && !signal.aborted)
    void askStoreAgain(refusedIn).catch((error: unknown) =>
      console.warn('[sync] Pro not asked again', error),
    );
  if (signal.aborted) return;
  await shareTraces(setIsSynced);
});

export const keepSynced = setup<
  {
    pull: boolean;
    pulling: boolean;
    again: boolean;
    wait: number;
  },
  Kick,
  { listen: typeof listen; round: typeof round },
  {},
  { want: undefined; failed: undefined },
  {},
  'retry'
>({
  actors: { listen, round },
  actions: {
    want: assign({ pull: ({ context, event }) => context.pull || event.pull }),
    failed: assign(({ context }) => ({
      pull: context.pull || context.pulling,
      wait: Math.min(Math.max(context.wait * 2, FIRST_RETRY_MS), LAST_RETRY_MS),
    })),
  },
  delays: { retry: ({ context }) => context.wait },
}).createMachine({
  context: { pull: true, pulling: false, again: false, wait: 0 },
  invoke: { src: 'listen' },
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
          { guard: ({ context }) => context.again, target: 'soon', actions: assign({ wait: 0 }) },
          { target: 'idle', actions: assign({ wait: 0 }) },
        ],
        onError: [
          {
            guard: ({ context }) => context.again,
            target: 'soon',
            actions: ['failed', ({ event }) => console.warn('[sync] round failed', event.error)],
          },
          {
            target: 'backingOff',
            actions: [
              'failed',
              ({ context, event }) =>
                console.warn('[sync] trying again in', context.wait, 'ms', event.error),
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
});
