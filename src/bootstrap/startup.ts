import * as SplashScreen from 'expo-splash-screen';
import { assign, enqueueActions, fromPromise, setup, type PromiseActorLogic } from 'xstate';

import { dayClock, type DayEvent } from './day';
import { keepSynced } from './keep-synced';
import { finishAdopting } from '@/account/adopt';
import { checkSession, endSession, signOut } from '@/account/session';
import { forgetAccount, keepAccount, replaceAccount } from '@/account/store';
import { restored } from '@/account/sync';
import { seed } from '@/challenges/library';
import { account, LOCAL, type Account } from '@/storage/account';
import { answerNow } from '@/storage/consent';
import { migrateDatabase } from '@/storage/database';
import { settleUnasked, sweepSharedClips } from '@/storage/set-files';
import { keepFreezes } from '@/streak/store';
import { today, type Day } from '@/lib/day';
import { recovery } from '@/workout/recovery';
import { deleteOldVideos, deleteOrphanVideos, findOpenWorkout } from '@/workout/store';

type Context = {
  error: string;
  /** Today, turned at midnight and read again when the app returns (`dayClock`). */
  today: Day;
  /** The workout a session left open, offered back before anything else shows. */
  open: { id: string } | null;
  /** A failure/retry or recovery must never hide the native splash a second time. */
  splashHidden: boolean;
};

/**
 * Gets the phone ready before any screen reads it: opens the database, brings its tables up to date, keeps
 * an account (the `local` placeholder on a first launch, so everything works offline without signing in;
 * an adopt or a move of unasked traces the app was killed in is finished first), adds our challenges, and offers back a workout left
 * open. Once ready it checks the session with the server (`checkSession`) and keeps syncing
 * (`keepSynced`), which also notices when Profile or League signs you in. Sign out (on Me) clears the
 * phone back to the placeholder and starts again from there; so does a deletion. The splash stays up until
 * there is something to show; `error` stays set while a Retry runs. Each step lives with its owner; this
 * only orders them. It also keeps today for the screens (`dayClock`), from launch on, and once ready
 * writes the freezes of days that are over and deletes videos past 30 days, at launch and at each new day.
 * Home never waits on the network: what the server holds comes down with `keepSynced`'s first pull.
 *
 *   migrating --> identifying --> seeding --> checking --> reading --> ready
 *       ^    \           \              \--> recovering (Save / Discard) --> ready
 *       |     \-----------\--------------\--> failed (shows the error) --retry
 *   ready --signOut--> signingOut --> identifying
 *   ready --deleted--> forgetting --> identifying
 *   ready --replace--> replacing --> identifying
 */
// Positional generics (no type assertions allowed): context, events, actors, children, actions.
export const startup = setup<
  Context,
  | { type: 'retry' }
  | { type: 'dataReady'; error?: string }
  | { type: 'signOut' }
  | { type: 'deleted' }
  | { type: 'replace'; next: Account }
  | DayEvent,
  {
    migrate: PromiseActorLogic<void>;
    identify: PromiseActorLogic<void>;
    session: typeof checkSession;
    signOut: typeof signOut;
    forget: PromiseActorLogic<void>;
    replace: PromiseActorLogic<void, Account>;
    seed: PromiseActorLogic<void>;
    check: PromiseActorLogic<{ id: string } | null>;
    recovery: typeof recovery;
    dayClock: typeof dayClock;
    keepSynced: typeof keepSynced;
  },
  { recovery: 'recovery' },
  { hideSplash: undefined; fail: undefined; newDay: undefined }
>({
  actors: {
    migrate: fromPromise(() => migrateDatabase()),
    identify: fromPromise(async () => {
      await finishAdopting();
      if (!account()) keepAccount(LOCAL);
      // A move of unasked traces the app was killed in, or that failed, finishes under the answer kept.
      await settleUnasked(answerNow());
    }),
    session: checkSession,
    signOut,
    // The cookie first, as for Sign out: one left behind would be taken over at the next launch.
    forget: fromPromise(async () => {
      await endSession();
      await forgetAccount();
    }),
    replace: fromPromise(({ input }) => replaceAccount(input)),
    seed: fromPromise(async () => seed()),
    check: fromPromise(async () => {
      // Until then a video without a set may be one whose set a pull is still bringing back.
      // A phone that never signs in never pulls, so only the 30-day sweep (`newDay`) clears its videos.
      if (restored()) deleteOrphanVideos();
      return findOpenWorkout();
    }),
    recovery,
    dayClock,
    keepSynced,
  },
  actions: {
    hideSplash: enqueueActions(({ context, enqueue }) => {
      if (context.splashHidden) return;
      enqueue(() => SplashScreen.hide());
      enqueue.assign({ splashHidden: true });
    }),
    fail: assign({ error: ({ event }) => ('error' in event ? String(event.error) : '') }),
    // At launch and each new day: the freezes of days that are over, videos past 30 days, shared clips past a day.
    newDay: ({ context }) => {
      try {
        keepFreezes(context.today);
      } catch (error) {
        // Nothing is lost: the next launch or day writes them.
        console.warn('[streak] could not keep freezes', error);
      }
      try {
        deleteOldVideos(context.today);
      } catch (error) {
        console.warn('[videos] could not delete old videos', error);
      }
      try {
        sweepSharedClips();
      } catch (error) {
        console.warn('[videos] could not delete old shared clips', error);
      }
    },
  },
}).createMachine({
  context: {
    error: '',
    today: today(),
    open: null,
    splashHidden: false,
  },
  invoke: { src: 'dayClock' },
  on: { day: { actions: assign({ today: ({ event }) => event.day }) } },
  initial: 'migrating',
  states: {
    migrating: {
      invoke: {
        src: 'migrate',
        onDone: 'identifying',
        onError: { target: 'failed', actions: 'fail' },
      },
    },
    identifying: {
      invoke: {
        src: 'identify',
        onDone: 'seeding',
        onError: { target: 'failed', actions: 'fail' },
      },
    },
    seeding: {
      invoke: { src: 'seed', onDone: 'checking', onError: { target: 'failed', actions: 'fail' } },
    },
    checking: {
      invoke: {
        src: 'check',
        onDone: { target: 'reading', actions: assign({ open: ({ event }) => event.output }) },
        onError: { target: 'failed', actions: 'fail' },
      },
    },
    reading: {
      // The root mounts the shared provider and the screens here, after migration and seeding. Once they
      // are laid out over the first complete read, dataReady hides the splash; a first read that failed
      // shows the error with Retry.
      on: {
        dataReady: [
          { guard: ({ event }) => event.error !== undefined, target: 'failed', actions: 'fail' },
          { guard: ({ context }) => context.open !== null, target: 'recovering' },
          { target: 'ready' },
        ],
      },
    },
    recovering: {
      entry: 'hideSplash',
      invoke: {
        src: 'recovery',
        id: 'recovery',
        input: ({ context }) => ({ id: context.open?.id ?? '' }),
        onDone: 'ready',
      },
    },
    ready: {
      entry: ['hideSplash', 'newDay'],
      // Offline the check answers `unknown`; it throws only when taking over a session failed on the
      // phone, and Retry finishes that adopt (`finishAdopting`) before anything syncs.
      invoke: [
        { src: 'session', onError: { target: 'failed', actions: 'fail' } },
        { src: 'keepSynced' },
      ],
      on: {
        // The clock tells the day again at each return to the front: only a new one cleans up.
        day: {
          guard: ({ context, event }) => event.day !== context.today,
          actions: [assign({ today: ({ event }) => event.day }), 'newDay'],
        },
        signOut: 'signingOut',
        deleted: 'forgetting',
        replace: 'replacing',
      },
    },
    // Profile's Sign out, once it sent what was waiting: the screens go, the database is cleared back to
    // the placeholder, and the app starts again from there.
    signingOut: {
      invoke: {
        src: 'signOut',
        onDone: 'identifying',
        // The account row couldn't be written: you stay signed in.
        onError: {
          target: 'ready',
          actions: ({ event }) => console.warn('[account] sign-out failed', event.error),
        },
      },
    },
    // Delete account or Delete my data (Me), once the server has deleted it: the screens go, then the phone
    // is cleared back to the placeholder and the session ends.
    forgetting: {
      invoke: {
        src: 'forget',
        onDone: 'identifying',
        onError: { target: 'failed', actions: 'fail' },
      },
    },
    // Sign in over another Google account's data (the card asked): theirs goes, the new account is kept,
    // and the app starts again from there, our challenges added back.
    replacing: {
      invoke: {
        src: 'replace',
        input: ({ event }) => (event.type === 'replace' ? event.next : LOCAL),
        onDone: 'identifying',
        onError: { target: 'failed', actions: 'fail' },
      },
    },
    failed: { entry: 'hideSplash', on: { retry: 'migrating' } },
  },
});
