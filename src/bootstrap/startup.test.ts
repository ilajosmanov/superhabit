import { createActor, fromPromise, waitFor } from 'xstate';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import * as SplashScreen from 'expo-splash-screen';

import { startup } from './startup';
import type { Account } from '@/storage/account';
import { recovery } from '@/workout/recovery';

vi.mock('@/challenges/library', () => ({}));
const freezes = vi.hoisted(() => ({ keep: vi.fn() }));
vi.mock('@/streak/store', () => ({ keepFreezes: freezes.keep }));
vi.mock('@/storage/database', () => ({}));
// Signed in before, and the server can't be reached: the usual launch.
const kept = vi.hoisted(() => ({
  account: vi.fn((): Account | null => ({ id: 'me', name: 'Me', image: null })),
}));
vi.mock('@/storage/account', () => ({ account: kept.account }));
// You said yes to sharing; traces left in unasked/ by a move cut short go where it sends them.
const traces = vi.hoisted(() => ({ settle: vi.fn(async (_answer: boolean | null) => {}) }));
vi.mock('@/storage/consent', () => ({ answerNow: () => true }));
const shared = vi.hoisted(() => ({ sweep: vi.fn() }));
vi.mock('@/storage/set-files', () => ({
  settleUnasked: traces.settle,
  sweepSharedClips: shared.sweep,
}));
vi.mock('@/account/adopt', () => ({ finishAdopting: () => {} }));
vi.mock('@/account/store', () => ({}));
vi.mock('@/account/session', async () => {
  const { fromPromise: promise } = await import('xstate');
  return {
    checkSession: promise(async () => 'unknown'),
    signOut: promise(async () => {}),
    endSession: async () => {},
  };
});
vi.mock('@/account/auth-client', () => ({}));
// The server already gave this phone what it holds, unless a test says otherwise.
const synced = vi.hoisted(() => ({ restored: vi.fn(() => true) }));
vi.mock('@/account/sync', () => ({ restored: synced.restored }));
vi.mock('./keep-synced', async () => {
  const { fromCallback } = await import('xstate');
  return { keepSynced: fromCallback(() => {}) };
});
const videos = vi.hoisted(() => ({ deleteOrphans: vi.fn(), deleteOld: vi.fn() }));
vi.mock('@/workout/store', async (original) => ({
  ...(await original<typeof import('@/workout/store')>()),
  deleteOrphanVideos: videos.deleteOrphans,
  deleteOldVideos: videos.deleteOld,
  findOpenWorkout: () => null,
}));
vi.mock('react-native-nitro-google-signin', () => ({}));
vi.mock('expo-network', () => ({}));
vi.mock('drizzle-orm/expo-sqlite', () => ({}));
vi.mock('expo-file-system', () => ({}));
vi.mock('reprepgo-gzip-file', () => ({}));
vi.mock('expo-constants', () => ({ default: {} }));
vi.mock('expo-splash-screen', () => ({ hide: vi.fn() }));
vi.mock('react-native', () => ({
  AppState: { addEventListener: () => ({ remove: () => {} }) },
}));

const fine = fromPromise(async () => {});
type Open = { id: string } | null;
const nothingOpen = fromPromise<Open>(async () => null);

describe('startup', () => {
  afterEach(() => {
    vi.useRealTimers();
    synced.restored.mockReturnValue(true);
    kept.account.mockReturnValue({ id: 'me', name: 'Me', image: null });
  });

  it('keeps the splash over prepared data until the shared tables have first read', async () => {
    const actor = createActor(
      startup.provide({ actors: { migrate: fine, seed: fine, check: nothingOpen } }),
    ).start();
    // A notification before the database is prepared must not open the gate.
    actor.send({ type: 'dataReady' });
    await waitFor(actor, (s) => s.matches('reading'));
    expect(SplashScreen.hide).not.toHaveBeenCalled();

    actor.send({ type: 'dataReady' });
    expect(actor.getSnapshot().matches('ready')).toBe(true);
    expect(SplashScreen.hide).toHaveBeenCalledTimes(1);
    actor.send({ type: 'dataReady' });
    expect(SplashScreen.hide).toHaveBeenCalledTimes(1);
    actor.stop();
  });

  it('shows a failed start and gets ready on retry, seeding after migrating', async () => {
    let tries = 0;
    const migrate = fromPromise(async () => {
      tries += 1;
      if (tries === 1) throw new Error('unable to open database file');
    });
    let seeded = false;
    const seed = fromPromise(async () => {
      seeded = true;
    });
    const actor = createActor(
      startup.provide({ actors: { migrate, seed, check: nothingOpen } }),
    ).start();

    const failed = await waitFor(actor, (s) => s.matches('failed'));
    expect(failed.context.error).toBe('Error: unable to open database file');
    expect(seeded).toBe(false);
    expect(SplashScreen.hide).toHaveBeenCalledTimes(1);

    actor.send({ type: 'retry' });
    await waitFor(actor, (s) => s.matches('reading'));
    actor.send({ type: 'dataReady' });
    await waitFor(actor, (s) => s.matches('ready'));
    expect(seeded).toBe(true);
    expect(SplashScreen.hide).toHaveBeenCalledTimes(1);
    actor.stop();
  });

  it('shows the error with Retry when the first read of the tables fails, and reads again on retry', async () => {
    const actor = createActor(
      startup.provide({ actors: { migrate: fine, seed: fine, check: nothingOpen } }),
    ).start();
    await waitFor(actor, (s) => s.matches('reading'));

    actor.send({ type: 'dataReady', error: 'Error: disk I/O error' });
    expect(actor.getSnapshot().matches('failed')).toBe(true);
    expect(actor.getSnapshot().context.error).toBe('Error: disk I/O error');

    actor.send({ type: 'retry' });
    await waitFor(actor, (s) => s.matches('reading'));
    actor.send({ type: 'dataReady' });
    expect(actor.getSnapshot().matches('ready')).toBe(true);
    actor.stop();
  });

  it('offers a workout left open before anything shows, and Discard once Save fails', async () => {
    const discarded: string[] = [];
    const actor = createActor(
      startup.provide({
        actors: {
          migrate: fine,
          seed: fine,
          check: fromPromise<Open>(async () => ({ id: 'left' })),
          recovery: recovery.provide({
            actors: {
              save: fromPromise<void, string>(async () => {
                throw new Error('disk full');
              }),
              discard: fromPromise<void, string>(async ({ input }) => {
                discarded.push(input);
              }),
            },
          }),
        },
      }),
    ).start();

    await waitFor(actor, (s) => s.matches('reading'));
    expect(SplashScreen.hide).not.toHaveBeenCalled();
    actor.send({ type: 'dataReady' });
    const asking = await waitFor(actor, (s) => s.matches('recovering'));
    expect(SplashScreen.hide).toHaveBeenCalledTimes(1);
    const prompt = asking.children.recovery;
    prompt?.send({ type: 'save' });
    await waitFor(prompt ?? actor, () => prompt?.getSnapshot().value === 'saveFailed');
    expect(actor.getSnapshot().matches('recovering')).toBe(true);
    prompt?.send({ type: 'discard' });

    await waitFor(actor, (s) => s.matches('ready'));
    expect(discarded).toEqual(['left']);
    expect(SplashScreen.hide).toHaveBeenCalledTimes(1);
    actor.stop();
  });

  it('finishes a move of unasked traces the app was killed in before Home, and shows Retry when it fails', async () => {
    let moved = () => {};
    traces.settle.mockImplementationOnce(() => new Promise<void>((resolve) => (moved = resolve)));
    const actor = createActor(
      startup.provide({ actors: { migrate: fine, seed: fine, check: nothingOpen } }),
    ).start();
    await vi.waitFor(() => expect(traces.settle).toHaveBeenCalledWith(true));
    expect(actor.getSnapshot().matches('identifying')).toBe(true);
    moved();
    await waitFor(actor, (s) => s.matches('reading'));
    actor.stop();

    traces.settle.mockRejectedValueOnce(new Error('disk full'));
    const failing = createActor(
      startup.provide({ actors: { migrate: fine, seed: fine, check: nothingOpen } }),
    ).start();
    await waitFor(failing, (s) => s.matches('failed'));
    expect(failing.getSnapshot().context.error).toContain('disk full');
    failing.stop();
  });

  it('shows Retry when taking over a session at launch failed on the phone, before anything syncs', async () => {
    const actor = createActor(
      startup.provide({
        actors: {
          migrate: fine,
          seed: fine,
          check: nothingOpen,
          session: fromPromise(async (): Promise<'ok' | 'gone' | 'unknown'> => {
            throw new Error('could not move the files');
          }),
        },
      }),
    ).start();
    await waitFor(actor, (s) => s.matches('reading'));
    actor.send({ type: 'dataReady' });
    await waitFor(actor, (s) => s.matches('failed'));
    expect(actor.getSnapshot().context.error).toContain('could not move the files');
    actor.stop();
  });

  it('starts again from the placeholder after Sign out or a deletion, with no sign-in in the way', async () => {
    const identified: string[] = [];
    const identify = fromPromise(async () => {
      identified.push('identify');
    });
    let cleared = false;
    const forget = fromPromise(async () => {
      cleared = true;
    });
    const actor = createActor(
      startup.provide({
        actors: { migrate: fine, seed: fine, check: nothingOpen, signOut: fine, identify, forget },
      }),
    ).start();
    await waitFor(actor, (s) => s.matches('reading'));
    actor.send({ type: 'dataReady' });
    actor.send({ type: 'signOut' });
    await waitFor(actor, (s) => s.matches('reading'));
    expect(identified).toHaveLength(2);
    actor.send({ type: 'dataReady' });
    actor.send({ type: 'deleted' });
    await waitFor(actor, (s) => s.matches('reading'));
    expect(cleared).toBe(true);
    expect(identified).toHaveLength(3);
    actor.stop();
  });

  it("signing in over another account's data clears it, keeps the new account and adds our challenges back", async () => {
    const steps: string[] = [];
    const seed = fromPromise(async () => {
      steps.push('seed');
    });
    const replace = fromPromise<void, Account>(async ({ input }) => {
      steps.push(`replace ${input.id}`);
    });
    const actor = createActor(
      startup.provide({ actors: { migrate: fine, seed, check: nothingOpen, replace } }),
    ).start();
    await waitFor(actor, (s) => s.matches('reading'));
    actor.send({ type: 'dataReady' });
    actor.send({ type: 'replace', next: { id: 'ann', name: 'Ann', image: null } });
    await waitFor(actor, (s) => s.matches('reading'));
    expect(steps).toEqual(['seed', 'replace ann', 'seed']);
    actor.stop();
  });

  it('opens Home without waiting on the network, and keeps videos without a set until a pull has run', async () => {
    const launch = () =>
      createActor(startup.provide({ actors: { migrate: fine, seed: fine } })).start();
    // Never pulled (signed in again, or never signed in): no wait before Home, the videos stay.
    synced.restored.mockReturnValue(false);
    const first = launch();
    await waitFor(first, (s) => s.matches('reading'));
    first.stop();
    expect(videos.deleteOrphans).not.toHaveBeenCalled();

    // A later launch after a pull: the cleanup runs.
    synced.restored.mockReturnValue(true);
    const later = launch();
    await waitFor(later, (s) => s.matches('reading'));
    later.stop();
    expect(videos.deleteOrphans).toHaveBeenCalledTimes(1);
  });

  it('writes freezes and deletes old videos and shared clips once ready, and again on each new day', async () => {
    freezes.keep.mockClear();
    videos.deleteOld.mockClear();
    shared.sweep.mockClear();
    const actor = createActor(
      startup.provide({ actors: { migrate: fine, seed: fine, check: nothingOpen } }),
    ).start();
    await waitFor(actor, (s) => s.matches('reading'));
    expect(freezes.keep).not.toHaveBeenCalled();
    actor.send({ type: 'dataReady' });
    const { today } = actor.getSnapshot().context;
    expect(freezes.keep).toHaveBeenCalledWith(today);
    expect(videos.deleteOld).toHaveBeenCalledWith(today);
    expect(shared.sweep).toHaveBeenCalledTimes(1);

    actor.send({ type: 'day', day: '2030-01-02' });
    expect(freezes.keep).toHaveBeenLastCalledWith('2030-01-02');
    expect(videos.deleteOld).toHaveBeenLastCalledWith('2030-01-02');
    expect(freezes.keep).toHaveBeenCalledTimes(2);
    expect(shared.sweep).toHaveBeenCalledTimes(2);
    actor.stop();
  });

  it('shows the error when the phone could not be cleared after a deletion, never going on as that account', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const forget = fromPromise<void>(async () => {
      throw new Error('disk I/O error');
    });
    const actor = createActor(
      startup.provide({ actors: { migrate: fine, seed: fine, check: nothingOpen, forget } }),
    ).start();
    await waitFor(actor, (s) => s.matches('reading'));
    actor.send({ type: 'dataReady' });
    actor.send({ type: 'deleted' });
    const failed = await waitFor(actor, (s) => s.matches('failed'));
    expect(failed.context.error).toBe('Error: disk I/O error');
    actor.stop();
  });
});
