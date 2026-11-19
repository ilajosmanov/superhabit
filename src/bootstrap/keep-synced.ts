import { addNetworkStateListener } from 'expo-network';
import { addDatabaseChangeListener } from 'expo-sqlite';
import { AppState } from 'react-native';
import { assign, fromCallback, fromPromise, setup } from 'xstate';

import { sharingNow } from '@/account/consent';
import { isPaid } from '@/account/store';
import { shareTraces } from '@/account/share-traces';
import { syncRound } from '@/account/sync';
import { startOver } from './start-over';
import { account } from '@/storage/account';
import { setIsSynced } from '@/workout/store';

const FIRST_RETRY_MS = 5_000;
const LAST_RETRY_MS = 5 * 60_000;

/** Something may need sending; `pull` when what the server holds may have changed too. */
type Kick = { type: 'kick'; pull: boolean };

/** Who the kept account is, whether its session is gone, shares, is on Pro: a change kicks a round. */
const who = () => {
  const kept = account();
  return `${kept?.id}:${kept?.signedOut}:${sharingNow()}:${isPaid()}`;
};

// When to look again: the app comes back to the front, the network comes back, a change is queued, or the
// kept account changed (signed in, Share made an anonymous user, sharing turned on, Pro bought: it pulls).
const listen = fromCallback(({ sendBack }) => {
  let was = who();
  const foreground = AppState.addEventListener('change', (state) => {
    if (state === 'active') sendBack({ type: 'kick', pull: true });
  });
  const network = addNetworkStateListener(({ isInternetReachable }) => {
    if (isInternetReachable) sendBack({ type: 'kick', pull: true });
  });
  // Our own sends change the outbox too: the send that follows finds nothing and stops.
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

// An anonymous user the server ended goes back to `local` first; then the traces whose workouts the server
// now has, a turn each (`shareTraces`).
// Stopped (startup left `ready`, for Retry): a stage waiting its turn doesn't start.
const round = fromPromise<void, boolean>(async ({ input: pull, signal }) => {
  await startOver();
  if (signal.aborted) return;
  await syncRound(pull);
  if (signal.aborted) return;
  await shareTraces(setIsSynced);
});

/**
 * Keeps your account on the server up to date: sends, and on Pro pulls, at the start, when the app comes back
 * to the front and when the network does, and once the kept account changes (signed in, Share made an
 * anonymous user, sharing turned on, Pro bought or ended); sends a second after a change is queued (Done, a
 * join, a freeze). Each round then shares the traces waiting to go. A failure tries again later, slower each
 * time, up to 5 minutes apart, or at once on the next kick. Nothing goes while the account is the `local`
 * placeholder or a Google session the server ended (until you sign in again); an anonymous one goes back to
 * `local` next round (`syncRound`).
 *
 *   running --done--> idle --kick--> soon --1 s--> running
 *      |  \--done or failed, kicked meanwhile--> soon
 *      \--failed--> backingOff --5 s, 10 s … 5 min--> running   (a kick: --> soon)
 */
// Positional generics (no type assertions allowed): context, events, actors, children, actions, guards,
// delays.
export const keepSynced = setup<
  {
    /** The next round pulls too. */
    pull: boolean;
    /** This round pulls. */
    pulling: boolean;
    /** A kick came while this round ran: another follows. */
    again: boolean;
    /** The last wait before trying again; 0 after a success. */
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
    // The round's pull isn't lost, and the next wait is longer.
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
    // A burst of kicks makes one round.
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
            // You did something meanwhile: try again in a second, not after the backoff.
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
      // You did something, or the network came back: no need to wait out the backoff.
      on: { kick: { target: 'soon', actions: 'want' } },
    },
  },
});
