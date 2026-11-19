import { describe, expect, it, vi } from 'vite-plus/test';

import { countAt, countText, liveCount, smoothAt, type Counted, type SetGot } from './live-count';

vi.mock('@/storage/set-files', () => ({ takeOf: vi.fn(), traceOf: vi.fn() }));

function frames(from: number, to: number, count: (t: number) => Partial<Counted>): Counted[] {
  const kept: Counted[] = [];
  for (let t = from; t <= to; t += 100) kept.push({ t, reps: 0, heldMs: 0, ...count(t) });
  return kept;
}

const TAKE = { startMs: 10_000, endMs: 20_000, videoAnchorMs: 10_200 };
const SQUATS: SetGot = { exercise: 'squat', amount: 5, goal: 5, met: true };

describe('a live rep count', () => {
  const reps = frames(0, 20_000, (t) => ({
    reps: [4000, 8000, 12_000, 15_000, 18_000].filter((at) => t >= at).length,
  }));

  it("steps up at each rep, in the take's own time, from the reps earlier takes counted", () => {
    const live = liveCount(reps, TAKE, SQUATS, false);
    expect(live).toEqual({
      hold: false,
      at: [-6.2, -2.2, 1.8, 4.8, 7.8],
      value: [1, 2, 3, 4, 5],
      litFrom: 5,
    });
    if (!live) return;
    expect([0, 1.79, 1.8, 6, 9].map((s) => countAt(live, s))).toEqual([2, 2, 3, 4, 5]);
  });

  it('is lit from the goal, or from the end for as many as you can, and never when missed', () => {
    expect(liveCount(reps, TAKE, { ...SQUATS, goal: 3 }, false)?.litFrom).toBe(3);
    expect(liveCount(reps, TAKE, { ...SQUATS, goal: undefined }, false)?.litFrom).toBe(5);
    expect(liveCount(reps, TAKE, { ...SQUATS, goal: 8, met: false }, false)?.litFrom).toBe(
      Infinity,
    );
  });

  it("can't be told when the replay counts otherwise than the set saved, or the video has no anchor", () => {
    expect(liveCount(reps, TAKE, { ...SQUATS, amount: 6 }, false)).toBeNull();
    expect(liveCount(reps, { ...TAKE, videoAnchorMs: null }, SQUATS, false)).toBeNull();
    expect(liveCount(reps, undefined, SQUATS, false)).toBeNull();
  });
});

describe('a live hold', () => {
  const held = frames(0, 42_000, (t) => ({ heldMs: Math.min(30_000, Math.max(0, t - 12_000)) }));
  const PLANK: SetGot = { exercise: 'plank', amount: 30_000, goal: 30, met: true };
  const ONE = { startMs: 11_000, endMs: 42_000, videoAnchorMs: 11_000 };

  it('runs like a stopwatch between frames, from 0 before the hold to where it stopped', () => {
    const live = liveCount(held, ONE, PLANK, true);
    expect(live?.litFrom).toBe(30_000);
    if (!live) return;
    expect(live.at[0]).toBe(-1);
    expect(live.at.at(-1)).toBe(31);
    expect([-5, 0.5, 1.05, 11.37, 40].map((s) => Math.round(countAt(live, s)))).toEqual([
      0, 0, 50, 10_370, 30_000,
    ]);
  });

  it('ends on the hold as saved when the replay is a little off, and is off past a second', () => {
    expect(liveCount(held, ONE, { ...PLANK, amount: 29_400 }, true)?.value.at(-1)).toBe(29_400);
    expect(liveCount(held, ONE, { ...PLANK, amount: 30_700 }, true)?.value.at(-1)).toBe(30_700);
    expect(liveCount(held, ONE, { ...PLANK, amount: 28_000 }, true)).toBeNull();
  });

  it("ends a first take where the hold was when it stopped filming, not on the set's total", () => {
    const paused = frames(0, 50_000, (t) => ({
      heldMs:
        t < 22_000
          ? Math.max(0, t - 12_000)
          : t < 30_000
            ? 10_000
            : Math.min(30_000, 10_000 + t - 30_000),
    }));
    const first = { startMs: 11_000, endMs: 22_000, videoAnchorMs: 11_000 };
    const live = liveCount(paused, first, PLANK, true);
    expect(live?.value.at(-1)).toBe(10_000);
  });
});

describe('the progress bar', () => {
  it('glides to each new rep over 0.4 s, easing out, and follows a hold as it runs', () => {
    const reps = { hold: false, at: [1, 2], value: [1, 2], litFrom: 2 };
    expect(
      [0.5, 1, 1.2, 1.4, 1.5, 2.2].map((s) => Math.round(smoothAt(reps, s) * 1000) / 1000),
    ).toEqual([0, 0, 0.875, 1, 1, 1.875]);
    const held = { hold: true, at: [0, 10], value: [0, 10_000], litFrom: 10_000 };
    expect(smoothAt(held, 2.5)).toBe(2500);
  });
});

describe('the count as drawn', () => {
  it('shows reps as a number and a hold as a stopwatch to tenths', () => {
    expect(countText(false, 12)).toBe('12');
    expect(countText(true, 0)).toBe('0:00.0');
    expect(countText(true, 9_960)).toBe('0:09.9');
    expect(countText(true, 83_450)).toBe('1:23.4');
  });
});
