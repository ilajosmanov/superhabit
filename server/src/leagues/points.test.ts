import { describe, expect, it } from 'vite-plus/test';

import { addDays, RATES, weekPoints } from './points';

const reps = (exercise: string, goal: object, n: number) => ({
  exercise,
  goal,
  reps: n,
  heldMs: 0,
});

describe('points', () => {
  it('bridges rest without increasing the bonus and still counts optional training on rest', () => {
    const work = { day: '2026-11-20', ...reps('squat', { type: 'reps', n: 100 }, 100) };
    const kept = new Set(['2026-11-18', '2026-11-20']);
    const rest = new Set(['2026-11-19']);
    expect(weekPoints([work], kept, rest)).toBe(105);
    expect(weekPoints([work], new Set([...kept, '2026-11-19']), rest)).toBe(110);
    expect(weekPoints([work], kept)).toBe(100);
  });
  it('scores the work done, up to the goal, weighted by how hard the exercise is', () => {
    // One set in a week with no streak: its points alone.
    const score = (set: ReturnType<typeof reps>) =>
      weekPoints([{ day: '2026-11-20', ...set }], new Set());
    const squats = (n: number) => score(reps('squat', { type: 'reps', n: 10 }, n));
    expect(squats(10)).toBe(10);
    expect(squats(5)).toBe(5);
    expect(squats(30)).toBe(10);
    expect(score(reps('squat', { type: 'max' }, 30))).toBe(30);
    // 7.5 MET × 6.9 s against the squat's 3.8 × 2.57.
    expect(score(reps('burpee', { type: 'reps', n: 10 }, 10))).toBe(53);
    const plank = (heldMs: number) =>
      score({ exercise: 'plank', goal: { type: 'seconds', n: 30 }, reps: 0, heldMs });
    // 2.8 MET × 30 s: 8.6.
    expect(plank(30_000)).toBe(9);
    expect(plank(90_000)).toBe(9);
    // The week rounds once: three 8.6s make 26, where rounding each set would give 27.
    const planks = Array.from({ length: 3 }, () => ({
      day: '2026-11-20',
      exercise: 'plank',
      goal: { type: 'seconds', n: 30 },
      reps: 0,
      heldMs: 30_000,
    }));
    expect(weekPoints(planks, new Set())).toBe(26);
    expect(score(reps('handstand', { type: 'reps', n: 10 }, 10))).toBe(0);
    expect(score(reps('constructor', { type: 'reps', n: 10 }, 10))).toBe(0);
    // A goal below zero is no goal: it can't take points away.
    expect(score(reps('squat', { type: 'reps', n: -5 }, 10))).toBe(10);
  });

  it('adds 5% for each streak day before this one, up to 50%, and a frozen day keeps the streak', () => {
    const tenSquats = { day: '2026-11-20', ...reps('squat', { type: 'reps', n: 10 }, 10) };
    const daysBefore = (n: number) =>
      new Set(Array.from({ length: n }, (_, i) => addDays('2026-11-20', -i)));
    expect(weekPoints([tenSquats], new Set())).toBe(10);
    expect(weekPoints([tenSquats], daysBefore(1))).toBe(10);
    expect(weekPoints([tenSquats], daysBefore(5))).toBe(12);
    expect(weekPoints([tenSquats], daysBefore(30))).toBe(15);
    // Trained the day before yesterday; yesterday missed, or saved by a freeze.
    const gap = new Set(['2026-11-20', '2026-11-18']);
    expect(weekPoints([tenSquats], gap)).toBe(10);
    expect(weekPoints([tenSquats], new Set([...gap, '2026-11-19']))).toBe(11);
  });

  it('lists what a rep, or ten seconds of a hold, scores', () => {
    const rate = (exercise: string) => RATES.find((r) => r.exercise === exercise);
    expect(rate('squat')).toEqual({ exercise: 'squat', per: 'rep', points: 1 });
    // 7.5 MET × 6.9 s against the squat's 3.8 × 2.57.
    expect(rate('burpee')).toEqual({ exercise: 'burpee', per: 'rep', points: 5.3 });
    expect(rate('plank')).toEqual({ exercise: 'plank', per: '10 s', points: 2.9 });
  });
});
