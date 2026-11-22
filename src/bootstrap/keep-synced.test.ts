import { createActor, fromCallback, fromPromise, SimulatedClock } from 'xstate';
import { describe, expect, it, vi } from 'vite-plus/test';

import { keepSynced } from './keep-synced';
import type { Account } from '@/storage/account';

const writes = vi.hoisted(() => ({ heard: (_change: { tableName: string }) => {} }));
vi.mock('expo-network', () => ({ addNetworkStateListener: () => ({ remove: () => {} }) }));
vi.mock('expo-sqlite', () => ({
  addDatabaseChangeListener: (heard: typeof writes.heard) => {
    writes.heard = heard;
    return { remove: () => {} };
  },
}));
vi.mock('react-native', () => ({ AppState: { addEventListener: () => ({ remove: () => {} }) } }));
const stages = vi.hoisted(() => ({
  startOver: vi.fn(async () => {}),
  syncRound: vi.fn(
    async (pull: boolean): Promise<{ refusedIn: string | null; pulled: boolean }> => ({
      refusedIn: null,
      pulled: pull,
    }),
  ),
  askStoreAgain: vi.fn(async () => {}),
  shareTraces: vi.fn(async () => {}),
  freeUpSpace: vi.fn(),
  deleteOldVideos: vi.fn(),
}));
vi.mock('@/account/sync', () => ({ syncRound: stages.syncRound }));
vi.mock('@/account/purchases', () => ({ askStoreAgain: stages.askStoreAgain }));
vi.mock('@/account/share-traces', () => ({ shareTraces: stages.shareTraces }));
vi.mock('@/account/consent', () => ({ sharingNow: () => false }));
vi.mock('@/account/store', () => ({
  isPaid: () => fake.paid,
  videoBackup: () => ({ on: fake.backupOn, mobileData: false }),
}));
vi.mock('@/account/video-backup', () => ({
  hearVideosDeleteOn: async () => {},
  backUpVideo: async () => false,
  backedUp: () => () => false,
  backingUp: () => fake.paid && fake.backupOn,
  keepsOldVideo: (pulled: boolean) => pulled,
}));
vi.mock('./start-over', () => ({ startOver: stages.startOver }));
vi.mock('@/storage/set-files', () => ({ roomToFilm: () => fake.room }));
vi.mock('@/workout/store', () => ({
  setIsSynced: () => true,
  freeUpSpace: stages.freeUpSpace,
  deleteOldVideos: stages.deleteOldVideos,
}));
const fake = vi.hoisted(() => {
  const kept: Account = { id: 'ann', name: 'Ann', image: null, signedOut: false };
  return { kept, paid: false, room: true, backupOn: false };
});
vi.mock('@/storage/account', () => ({ account: () => fake.kept }));

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
function start(...outcomes: ('ok' | 'offline' | 'held' | 'heldOffline')[]) {
  const clock = new SimulatedClock();
  const rounds: boolean[] = [];
  const held: (() => void)[] = [];
  let tell = (_pull: boolean) => {};
  const actor = createActor(
    keepSynced.provide({
      actors: {
        listen: fromCallback(({ sendBack }) => {
          tell = (pull) => sendBack({ type: 'kick', pull });
        }),
        round: fromPromise<boolean, boolean>(async ({ input }) => {
          rounds.push(input);
          const outcome = outcomes.shift() ?? 'ok';
          if (outcome === 'offline') throw new TypeError('Network request failed');
          if (outcome === 'held' || outcome === 'heldOffline')
            await new Promise<void>((resolve) => held.push(resolve));
          if (outcome === 'heldOffline') throw new TypeError('Network request failed');
          return false;
        }),
      },
    }),
    { clock },
  ).start();
  const wait = async (ms: number) => {
    clock.increment(ms);
    await settle();
  };
  return { actor, rounds, held, wait, kick: (pull: boolean) => tell(pull) };
}

describe('keeping the account synced', () => {
  it('offline, tries again slower each time, and at once when you do something', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { rounds, wait, kick } = start('offline', 'offline', 'ok');
    await settle();
    expect(rounds).toEqual([true]);
    await wait(4_999);
    expect(rounds).toHaveLength(1);
    await wait(1);
    expect(rounds).toEqual([true, true]);
    await wait(9_000);
    expect(rounds).toHaveLength(2);
    kick(false);
    await wait(1_000);
    expect(rounds).toEqual([true, true, true]);
    await wait(10 * 60_000);
    expect(rounds).toHaveLength(3);
  });

  it('sends what was queued while a round ran, in one more round however many changes', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { rounds, held, wait, kick } = start('held', 'ok', 'held', 'ok');
    await settle();
    kick(false);
    kick(false);
    held[0]?.();
    await settle();
    await wait(999);
    expect(rounds).toHaveLength(1);
    await wait(1);
    expect(rounds).toEqual([true, false]);
    await wait(10 * 60_000);
    expect(rounds).toHaveLength(2);

    kick(false);
    await wait(600);
    kick(true);
    await wait(999);
    expect(rounds).toHaveLength(2);
    await wait(1);
    expect(rounds).toEqual([true, false, true]);
  });

  it('backs up beside the sync rounds: a long upload holds no round back, and the next video follows at once', async () => {
    fake.paid = true;
    fake.backupOn = true;
    const clock = new SimulatedClock();
    const rounds: boolean[] = [];
    const uploads: ((more: boolean) => void)[] = [];
    let tell = (_pull: boolean) => {};
    createActor(
      keepSynced.provide({
        actors: {
          listen: fromCallback(({ sendBack }) => {
            tell = (pull) => sendBack({ type: 'kick', pull });
          }),
          round: fromPromise<boolean, boolean>(async ({ input }) => {
            rounds.push(input);
            return false;
          }),
          upload: fromPromise<boolean>(() => new Promise((resolve) => uploads.push(resolve))),
        },
      }),
      { clock },
    ).start();
    await settle();
    expect(rounds).toEqual([true]);
    expect(uploads).toHaveLength(1);

    tell(false);
    clock.increment(1_000);
    await settle();
    expect(rounds).toEqual([true, false]);
    expect(uploads).toHaveLength(1);

    uploads[0]?.(true);
    await settle();
    expect(uploads).toHaveLength(2);
    uploads[1]?.(true);
    await settle();
    expect(uploads).toHaveLength(3);
    uploads[2]?.(false);
    await settle();
    clock.increment(10 * 60_000);
    await settle();
    expect(uploads).toHaveLength(3);
    expect(rounds).toHaveLength(2);
    fake.paid = false;
    fake.backupOn = false;
  });

  it('stops the upload under way once it may no longer back up; a mobile-data or sync change lets it finish', async () => {
    fake.paid = true;
    fake.backupOn = true;
    const signals: AbortSignal[] = [];
    let tell = (_pull: boolean) => {};
    createActor(
      keepSynced.provide({
        actors: {
          listen: fromCallback(({ sendBack }) => {
            tell = (pull) => sendBack({ type: 'kick', pull });
          }),
          round: fromPromise<boolean, boolean>(async () => false),
          upload: fromPromise<boolean>(
            ({ signal }) =>
              new Promise(() => {
                signals.push(signal);
              }),
          ),
        },
      }),
      { clock: new SimulatedClock() },
    ).start();
    await settle();
    tell(true);
    await settle();
    expect(signals.map((signal) => signal.aborted)).toEqual([false]);

    fake.backupOn = false;
    tell(true);
    await settle();
    expect(signals.map((signal) => signal.aborted)).toEqual([true]);
    fake.paid = false;
  });

  it('a change made during a round that fails is tried again in a second, not after the backoff', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { rounds, held, wait, kick } = start('heldOffline');
    await settle();
    kick(false);
    held[0]?.();
    await settle();
    await wait(1_000);
    expect(rounds).toEqual([true, true]);
  });

  it('buying Pro pulls the account back at once, not at the next foreground', async () => {
    const clock = new SimulatedClock();
    const rounds: boolean[] = [];
    const actor = createActor(
      keepSynced.provide({
        actors: {
          round: fromPromise<boolean, boolean>(async ({ input }) => {
            rounds.push(input);
            return false;
          }),
        },
      }),
      { clock },
    ).start();
    const settingsWritten = async () => {
      writes.heard({ tableName: 'settings' });
      clock.increment(1_000);
      await settle();
    };
    await settle();
    expect(rounds).toEqual([true]);
    await settingsWritten();
    expect(rounds).toEqual([true]);
    fake.paid = true;
    await settingsWritten();
    expect(rounds).toEqual([true, true]);
    actor.stop();
    fake.paid = false;
  });

  it('a pull the server refuses as not Pro asks the store again, and the round still shares traces', async () => {
    stages.syncRound.mockResolvedValueOnce({ refusedIn: 'ann:1', pulled: false });
    const actor = createActor(
      keepSynced.provide({ actors: { listen: fromCallback(() => {}) } }),
    ).start();
    await vi.waitFor(() => expect(stages.shareTraces).toHaveBeenCalled());
    expect(stages.askStoreAgain).toHaveBeenCalledWith('ann:1');
    actor.stop();
  });

  it('a refusal heard after the rounds stopped (startup went to Retry) asks nothing', async () => {
    stages.askStoreAgain.mockClear();
    let answer = (_result: { refusedIn: string | null; pulled: boolean }) => {};
    stages.syncRound.mockImplementationOnce(() => new Promise((resolve) => (answer = resolve)));
    const actor = createActor(
      keepSynced.provide({ actors: { listen: fromCallback(() => {}) } }),
    ).start();
    await vi.waitFor(() => expect(stages.syncRound).toHaveBeenCalled());
    actor.stop();
    answer({ refusedIn: 'ann:1', pulled: false });
    await settle();
    expect(stages.askStoreAgain).not.toHaveBeenCalled();
  });

  it('a round stopped while it waits its turn (startup went to Retry) starts nothing more', async () => {
    let turn = () => {};
    stages.startOver.mockImplementationOnce(() => new Promise<void>((resolve) => (turn = resolve)));
    const actor = createActor(
      keepSynced.provide({ actors: { listen: fromCallback(() => {}) } }),
    ).start();
    await vi.waitFor(() => expect(stages.startOver).toHaveBeenCalled());
    actor.stop();
    turn();
    await settle();
    expect(stages.syncRound).not.toHaveBeenCalled();
    expect(stages.shareTraces).not.toHaveBeenCalled();
  });

  it('frees space and sweeps old backed-up copies only after a round that pulled, when the cloud list is current', async () => {
    let tell = (_pull: boolean) => {};
    const clock = new SimulatedClock();
    createActor(
      keepSynced.provide({
        actors: {
          listen: fromCallback(({ sendBack }) => {
            tell = (pull) => sendBack({ type: 'kick', pull });
          }),
          upload: fromPromise<boolean>(async () => false),
        },
      }),
      { clock },
    ).start();
    await vi.waitFor(() => expect(stages.freeUpSpace).toHaveBeenCalledTimes(1));
    expect(stages.deleteOldVideos).toHaveBeenCalledTimes(1);
    expect(stages.deleteOldVideos.mock.calls[0][1]).toBe(true);
    tell(false);
    clock.increment(1_000);
    await vi.waitFor(() => expect(stages.syncRound).toHaveBeenCalledTimes(2));
    await settle();
    expect(stages.freeUpSpace).toHaveBeenCalledTimes(1);
    expect(stages.deleteOldVideos).toHaveBeenCalledTimes(1);

    stages.syncRound.mockResolvedValueOnce({ refusedIn: 'ann:1', pulled: false });
    tell(true);
    clock.increment(1_000);
    await vi.waitFor(() => expect(stages.syncRound).toHaveBeenCalledTimes(3));
    await settle();
    expect(stages.freeUpSpace).toHaveBeenCalledTimes(1);
    expect(stages.deleteOldVideos).toHaveBeenCalledTimes(1);
  });

  it('a failed upload waits, slower each time, and a sync round tries it again at once', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const clock = new SimulatedClock();
    let tell = (_pull: boolean) => {};
    let uploads = 0;
    createActor(
      keepSynced.provide({
        actors: {
          listen: fromCallback(({ sendBack }) => {
            tell = (pull) => sendBack({ type: 'kick', pull });
          }),
          round: fromPromise<boolean, boolean>(async () => false),
          upload: fromPromise<boolean>(async () => {
            uploads += 1;
            throw new TypeError('Network request failed');
          }),
        },
      }),
      { clock },
    ).start();
    await settle();
    expect(uploads).toBe(1);
    clock.increment(4_999);
    await settle();
    expect(uploads).toBe(1);
    clock.increment(1);
    await settle();
    expect(uploads).toBe(2);
    clock.increment(8_000);
    await settle();
    expect(uploads).toBe(2);
    tell(false);
    clock.increment(1_000);
    await settle();
    expect(uploads).toBe(3);
  });

  it('low on space after a round that only sent, pulls at once so it can free backed-up copies', async () => {
    fake.paid = true;
    fake.backupOn = true;
    const clock = new SimulatedClock();
    let tell = (_pull: boolean) => {};
    createActor(
      keepSynced.provide({
        actors: {
          listen: fromCallback(({ sendBack }) => {
            tell = (pull) => sendBack({ type: 'kick', pull });
          }),
          upload: fromPromise<boolean>(async () => false),
        },
      }),
      { clock },
    ).start();
    await vi.waitFor(() => expect(stages.freeUpSpace).toHaveBeenCalledTimes(1));
    fake.room = false;
    tell(false);
    clock.increment(1_000);
    await vi.waitFor(() => expect(stages.syncRound).toHaveBeenCalledTimes(2));
    await settle();
    clock.increment(1_000);
    await vi.waitFor(() => expect(stages.syncRound).toHaveBeenLastCalledWith(true));
    await vi.waitFor(() => expect(stages.freeUpSpace).toHaveBeenCalledTimes(2));
    Object.assign(fake, { room: true, paid: false, backupOn: false });
  });

  it('low on space with nothing backed up, a round that only sent pulls nothing more', async () => {
    const clock = new SimulatedClock();
    let tell = (_pull: boolean) => {};
    createActor(
      keepSynced.provide({
        actors: {
          listen: fromCallback(({ sendBack }) => {
            tell = (pull) => sendBack({ type: 'kick', pull });
          }),
          upload: fromPromise<boolean>(async () => false),
        },
      }),
      { clock },
    ).start();
    await vi.waitFor(() => expect(stages.syncRound).toHaveBeenCalledTimes(1));
    fake.room = false;
    tell(false);
    clock.increment(1_000);
    await vi.waitFor(() => expect(stages.syncRound).toHaveBeenCalledTimes(2));
    await settle();
    clock.increment(1_000);
    await settle();
    expect(stages.syncRound).toHaveBeenCalledTimes(2);
    fake.room = true;
  });
});
