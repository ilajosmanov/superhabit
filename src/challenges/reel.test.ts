import { describe, expect, it } from 'vite-plus/test';

import { set as kept } from '@/challenges/__fixtures__/progress';
import { expand, reps, seconds } from '@/workout/plan/plan';
import { dayReel, pointAt, reelOf } from './reel';
import type { StepResult } from '@/workout/plan/results';

const set = (seconds: number, takes: string[]): StepResult => ({
  id: 'set',
  workoutId: 'workout',
  planStep: 0,
  counterVersion: '1.0.0',
  exercise: 'squat',
  round: 1,
  startedAt: 0,
  endedAt: seconds * 1000,
  goal: reps(10),
  reps: 0,
  noReps: 0,
  heldMs: 0,
  attempts: [],
  takes,
  stats: null,
});

const clips = reelOf([set(30, ['a']), set(20, []), set(10, ['b', 'c'])]);

describe('the reel', () => {
  it('leaves out sets that were not filmed, keeping where each set sits', () => {
    expect(clips.map(({ set, takes }) => [set, takes])).toEqual([
      [0, ['a']],
      [2, ['b', 'c']],
    ]);
  });

  it.each([
    [0, { clip: 0, part: 0, into: 0 }],
    [0.375, { clip: 0, part: 0, into: 0.5 }],
    [0.8125, { clip: 1, part: 0, into: 0.5 }],
    [0.9375, { clip: 1, part: 1, into: 0.5 }],
    [1, { clip: 1, part: 1, into: 1 }],
    [1.5, { clip: 1, part: 1, into: 1 }],
  ])('finds the spot under %s of the bar, sized by how long each set ran', (x, spot) => {
    expect(pointAt(clips, x)).toEqual(spot);
  });
});

describe("a day's reel", () => {
  const steps = expand([
    {
      steps: [
        { exercise: 'pushup', goal: reps(10) },
        { exercise: 'rest', goal: seconds(30) },
      ],
      rounds: 2,
    },
  ]);

  it('plays the sets that have files, in the order you did them, each where it sits in the session', () => {
    const first = kept('w', 10, { id: 'one', planStep: 0, startedAt: 1 });
    const second = kept('w', 8, { id: 'two', planStep: 2, startedAt: 2 });
    const unfilmed = kept('x', 5, { id: 'three', planStep: 0, startedAt: 3 });
    const videos = new Map([
      ['one', ['one-0']],
      ['two', ['two-0', 'two-2']],
    ]);

    expect(dayReel(steps, [unfilmed, second, first], videos)).toEqual([
      { set: 0, result: { ...first, round: 1 }, takes: ['one-0'] },
      { set: 1, result: { ...second, round: 2 }, takes: ['two-0', 'two-2'] },
    ]);
  });
});
