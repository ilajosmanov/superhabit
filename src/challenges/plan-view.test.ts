import { describe, expect, it } from 'vite-plus/test';

import { numeralLabels, planView, trackedSets } from './plan-view';
import { defineChallenge, MAX, reps, seconds, type Session } from '@/workout/plan/plan';
import { circuit as makeCircuit, exerciseSet, ladderPart } from '@/workout/plan/structures';

const challenge = (session: Session) =>
  defineChallenge({
    name: 'Test',
    days: 1,
    restartOnMiss: false,
    dailyTotal: false,
    parts: session,
  });

const circuit = challenge([
  {
    steps: [
      { exercise: 'pushup', goal: reps(10) },
      { exercise: 'plank', goal: seconds(30) },
      { exercise: 'rest', goal: seconds(30) },
    ],
    rounds: 3,
  },
]);

describe('trackedSets', () => {
  it('says how the camera tracks reps, holds, or both', () => {
    const squats = challenge([{ steps: [{ exercise: 'squat', goal: MAX }], rounds: 1 }]);
    const plank = challenge([{ steps: [{ exercise: 'plank', goal: seconds(60) }], rounds: 1 }]);
    expect([squats, plank, circuit].map((c) => trackedSets(c).tracking)).toEqual([
      'The camera counts. Only full-range reps score.',
      'The camera times your hold. Stay in position to keep the clock running.',
      'The camera counts full-range reps and times your holds.',
    ]);
  });

  it('lists every exercise set in session order, leaving rests out', () => {
    expect(trackedSets(circuit).sets.map((set) => set.exercise)).toEqual([
      'pushup',
      'plank',
      'pushup',
      'plank',
      'pushup',
      'plank',
    ]);
  });
});

describe('planView', () => {
  it.each([
    [1, 0, '10S REST BETWEEN EXERCISES'],
    [2, 60, '2 ROUNDS · 10S REST BETWEEN EXERCISES · 60S REST BETWEEN ROUNDS'],
  ] as const)(
    'distinguishes exercise rests from round rests with %s rounds',
    (rounds, restBetweenRounds, label) => {
      const plan = challenge(
        makeCircuit({
          exercises: [exerciseSet('pushup', 15), exerciseSet('plank', 30)],
          rounds,
          restBetweenExercises: 10,
          restBetweenRounds,
        }),
      );
      expect(planView(plan).parts[0].label).toBe(label);
    },
  );

  it('says rounds and rest once a part and puts the phone line where the phone moves', () => {
    const tenFifteen = challenge([
      {
        steps: [
          { exercise: 'pushup', goal: reps(10) },
          { exercise: 'rest', goal: seconds(30) },
        ],
        rounds: 5,
      },
      {
        steps: [
          { exercise: 'squat', goal: reps(15) },
          { exercise: 'rest', goal: seconds(30) },
        ],
        rounds: 5,
      },
    ]);
    const { parts, single } = planView(tenFifteen);
    expect(parts).toEqual([
      {
        label: 'PART 1 · 5 ROUNDS · 30S REST BETWEEN ROUNDS',
        rounds: 5,
        rows: [{ exercise: 'pushup', goal: reps(10), move: 'Turn the phone sideways' }],
      },
      {
        label: 'PART 2 · 5 ROUNDS · 30S REST BETWEEN ROUNDS',
        rounds: 5,
        rows: [{ exercise: 'squat', goal: reps(15), move: 'Then stand the phone upright' }],
      },
    ]);
    expect(single).toBeNull();
  });

  it('keeps one phone line while the phone stays put', () => {
    const { parts, exercises } = planView(circuit);
    expect(parts).toEqual([
      {
        label: '3 ROUNDS · 30S REST BETWEEN ROUNDS',
        rounds: 3,
        rows: [
          { exercise: 'pushup', goal: reps(10), move: 'Turn the phone sideways' },
          { exercise: 'plank', goal: seconds(30) },
        ],
      },
    ]);
    expect(exercises).toEqual(['pushup', 'plank']);
  });

  it('gives a one-exercise, one-round session as a single row', () => {
    const fifty = challenge([{ steps: [{ exercise: 'pushup', goal: reps(50) }], rounds: 1 }]);
    expect(planView(fifty).single).toEqual({
      exercise: 'pushup',
      goal: reps(50),
      move: 'Turn the phone sideways',
    });
    const twice = challenge([{ steps: [{ exercise: 'pushup', goal: reps(50) }], rounds: 2 }]);
    expect(planView(twice).single).toBeNull();
  });
});

it('previews Build up endpoints and the final test without calling a growing number everyday', () => {
  const build = defineChallenge({
    name: 'Build up',
    days: 30,
    dailyTotal: false,
    restartOnMiss: false,
    parts: [
      { rounds: 1, steps: [{ exercise: 'pushup', goal: { type: 'reps', n: 10, last: 50 } }] },
    ],
  });
  const growing = planView(build).single;
  if (!growing) throw new Error('expected one growing row');
  expect(growing.preview?.amount).toBe('10 → 50');
  expect(numeralLabels(growing, 0, 30)).toEqual(['CLEAN REPS', 'BUILD UP']);
  const tested = {
    ...build,
    parts: [
      {
        rounds: 1,
        steps: [{ exercise: 'pushup', goal: { type: 'reps', n: 10, last: 50 }, test: true }],
      },
    ],
  } as const;
  const row = planView(tested).single;
  if (!row) throw new Error('expected one tested row');
  expect(row.preview).toEqual({ amount: '10 → 50', note: 'LAST DAY: MAX' });
  expect(numeralLabels(row, 0, 30)).toEqual(['CLEAN REPS', 'LAST DAY: MAX']);
  expect(planView(tested, 30).single).toMatchObject({ goal: { type: 'max' } });
  expect(planView(tested, 30).single).not.toHaveProperty('preview');
});

it("previews each rung of a ladder that builds up from that rung's own day-1 and last-day numbers", () => {
  const ladder = defineChallenge({
    name: 'Ladder',
    days: 30,
    dailyTotal: false,
    restartOnMiss: false,
    parts: ladderPart({
      shape: 'up',
      top: 3,
      exercises: [{ exercise: 'pushup', goal: { type: 'reps', n: 5, last: 15, climb: 2 } }],
    }),
  });
  expect(planView(ladder).parts.map((part) => part.rows[0].preview?.amount)).toEqual([
    '5 → 15',
    '7 → 17',
    '9 → 19',
  ]);
});
