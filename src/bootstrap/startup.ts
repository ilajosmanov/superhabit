import { uuid } from 'expo';
import * as SplashScreen from 'expo-splash-screen';
import { assign, enqueueActions, fromPromise, setup, type PromiseActorLogic } from 'xstate';

import { dayClock, type DayEvent } from './day';
import { foregroundTime } from './foreground-time';
import { keepSynced } from './keep-synced';
import { keepPurchases } from '@/account/purchases';
import { finishAdopting } from '@/account/adopt';
import { checkSession, endSession } from '@/account/session';
import { forgetAccount, keepAccount, replaceAccount } from '@/account/store';
import { restored } from '@/account/sync';
import { keepsOldVideo } from '@/account/video-backup';
import { readyVideoCache } from '@/account/video-cache';
import { seed } from '@/challenges/library';
import { identify } from '@/components/usage';
import { account, LOCAL, type Account } from '@/storage/account';
import { answerNow } from '@/storage/consent';
import { keepInstallId } from '@/storage/install';
import { migrateDatabase } from '@/storage/database';
import { settleUnasked, sweepSharedClips } from '@/storage/set-files';
import { keepFreezes } from '@/streak/store';
import { today, type Day } from '@/lib/day';
import { recovery } from '@/workout/recovery';
import { deleteOldVideos, deleteOrphanVideos, findOpenWorkout } from '@/workout/store';
import { warn } from '@/lib/log';

type Context = {
  error: string;
  today: Day;
  open: { id: string } | null;
  splashHidden: boolean;
};

export const startup = setup<
  Context,
  | { type: 'retry' }
  | { type: 'dataReady'; error?: string }
  | { type: 'deleted' }
  | { type: 'replace'; next: Account }
  | DayEvent,
  {
    migrate: PromiseActorLogic<void>;
    identify: PromiseActorLogic<void>;
    session: typeof checkSession;
    forget: PromiseActorLogic<void>;
    replace: PromiseActorLogic<void, Account>;
    seed: PromiseActorLogic<void>;
    check: PromiseActorLogic<{ id: string } | null>;
    recovery: typeof recovery;
    dayClock: typeof dayClock;
    foregroundTime: typeof foregroundTime;
    keepSynced: typeof keepSynced;
    keepPurchases: typeof keepPurchases;
  },
  { recovery: 'recovery' },
  { hideSplash: undefined; fail: undefined; newDay: undefined }
>({
  actors: {
    migrate: fromPromise(() => migrateDatabase()),
    identify: fromPromise(async () => {
      await readyVideoCache();
      await finishAdopting();
      const fresh = !account();
      if (fresh) keepAccount(LOCAL);
      identify({ id: keepInstallId(() => uuid.v4()), first: fresh });
      await settleUnasked(answerNow());
    }),
    session: checkSession,
    forget: fromPromise(async () => {
      await endSession();
      await forgetAccount();
    }),
    replace: fromPromise(({ input }) => replaceAccount(input)),
    seed: fromPromise(async () => seed()),
    check: fromPromise(async () => {
      if (restored()) deleteOrphanVideos();
      return findOpenWorkout();
    }),
    recovery,
    dayClock,
    foregroundTime,
    keepSynced,
    keepPurchases,
  },
  actions: {
    hideSplash: enqueueActions(({ context, enqueue }) => {
      if (context.splashHidden) return;
      enqueue(() => SplashScreen.hide());
      enqueue.assign({ splashHidden: true });
    }),
    fail: assign({ error: ({ event }) => ('error' in event ? String(event.error) : '') }),
    newDay: ({ context }) => {
      try {
        keepFreezes(context.today);
      } catch (error) {
        warn('streak', 'could not keep freezes', error);
      }
      try {
        deleteOldVideos(context.today, keepsOldVideo(false));
      } catch (error) {
        warn('videos', 'could not delete old videos', error);
      }
      try {
        sweepSharedClips();
      } catch (error) {
        warn('videos', 'could not delete old shared clips', error);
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
  invoke: [{ src: 'dayClock' }, { src: 'foregroundTime' }],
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
      invoke: [
        { src: 'session', onError: { target: 'failed', actions: 'fail' } },
        { src: 'keepSynced' },
        { src: 'keepPurchases' },
      ],
      on: {
        day: {
          guard: ({ context, event }) => event.day !== context.today,
          actions: [assign({ today: ({ event }) => event.day }), 'newDay'],
        },
        deleted: 'forgetting',
        replace: 'replacing',
      },
    },
    forgetting: {
      invoke: {
        src: 'forget',
        onDone: 'identifying',
        onError: { target: 'failed', actions: 'fail' },
      },
    },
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
