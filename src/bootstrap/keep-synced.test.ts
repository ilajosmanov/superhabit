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
  syncRound: vi.fn(async (): Promise<{ refusedIn: string | null }> => ({ refusedIn: null })),
  askStoreAgain: vi.fn(async () => {}),
  shareTraces: vi.fn(async () => {}),
}));
vi.mock('@/account/sync', () => ({ syncRound: stages.syncRound }));
vi.mock('@/account/purchases', () => ({ askStoreAgain: stages.askStoreAgain }));
vi.mock('@/account/share-traces', () => ({ shareTraces: stages.shareTraces }));
vi.mock('@/account/consent', () => ({ sharingNow: () => false }));
vi.mock('@/account/store', () => ({ isPaid: () => fake.paid }));
vi.mock('./start-over', () => ({ startOver: stages.startOver }));
vi.mock('@/workout/store', () => ({ setIsSynced: () => true }));
const fake = vi.hoisted(() => {
  const kept: Account = { id: 'ann', name: 'Ann', image: null, signedOut: false };
  return { kept, paid: false };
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
        round: fromPromise<void, boolean>(async ({ input }) => {
          rounds.push(input);
          const outcome = outcomes.shift() ?? 'ok';
          if (outcome === 'offline') throw new TypeError('Network request failed');
          if (outcome === 'held' || outcome === 'heldOffline')
            await new Promise<void>((resolve) => held.push(resolve));
          if (outcome === 'heldOffline') throw new TypeError('Network request failed');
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
          round: fromPromise<void, boolean>(async ({ input }) => void rounds.push(input)),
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
    stages.syncRound.mockResolvedValueOnce({ refusedIn: 'ann:1' });
    const actor = createActor(
      keepSynced.provide({ actors: { listen: fromCallback(() => {}) } }),
    ).start();
    await vi.waitFor(() => expect(stages.shareTraces).toHaveBeenCalled());
    expect(stages.askStoreAgain).toHaveBeenCalledWith('ann:1');
    actor.stop();
  });

  it('a refusal heard after the rounds stopped (startup went to Retry) asks nothing', async () => {
    stages.askStoreAgain.mockClear();
    let answer = (_result: { refusedIn: string | null }) => {};
    stages.syncRound.mockImplementationOnce(() => new Promise((resolve) => (answer = resolve)));
    const actor = createActor(
      keepSynced.provide({ actors: { listen: fromCallback(() => {}) } }),
    ).start();
    await vi.waitFor(() => expect(stages.syncRound).toHaveBeenCalled());
    actor.stop();
    answer({ refusedIn: 'ann:1' });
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
});
