import { expect, it } from 'vite-plus/test';
import {
  defineChallenge,
  expand,
  MAX,
  reps,
  seconds,
  sessionOn,
  setsIn,
  type Challenge,
  type Parts,
} from './plan';
import { circuit, exerciseSet, ladderPart, session } from './structures';

const challenge = (parts: Parts, changes: Partial<Challenge> = {}) =>
  defineChallenge({
    name: 'Training',
    days: 7,
    dailyTotal: false,
    restartOnMiss: false,
    parts,
    ...changes,
  });

it('grows reps and holds only on training days, rounding the intermediate target', () => {
  const c = challenge(
    [
      {
        rounds: 1,
        steps: [
          { exercise: 'pushup', goal: { type: 'reps', n: 10, last: 21 } },
          { exercise: 'plank', goal: { type: 'seconds', n: 20, last: 40 } },
        ],
      },
    ],
    { schedule: ['rest', 'training', 'rest', 'training', 'rest', 'training', 'rest'] },
  );
  expect([2, 4, 6].map((day) => expand(sessionOn(c, day)).map(({ goal }) => goal))).toEqual([
    [reps(10), seconds(20)],
    [reps(16), seconds(30)],
    [reps(21), seconds(40)],
  ]);
  expect(() => sessionOn(c, 1)).toThrow('rest');
  for (const day of [0, 8, 1.5]) expect(() => sessionOn(c, day)).toThrow('outside');
});

it('tests the last training day, with growth ending on the preceding training day', () => {
  const c = challenge(
    [
      {
        rounds: 2,
        steps: [
          { exercise: 'pushup', goal: { type: 'reps', n: 10, last: 20 }, test: true },
          { exercise: 'plank', goal: seconds(30), test: true },
          { exercise: 'rest', goal: seconds(15) },
        ],
      },
    ],
    {
      days: 8,
      schedule: ['training', 'rest', 'training', 'rest', 'training', 'rest', 'training', 'rest'],
    },
  );
  expect(
    [1, 3, 5, 7].map((day) =>
      sessionOn(c, day)[0]
        .steps.slice(0, 2)
        .map(({ goal }) => goal),
    ),
  ).toEqual([
    [reps(10), seconds(30)],
    [reps(15), seconds(30)],
    [reps(20), seconds(30)],
    [MAX, MAX],
  ]);
  expect(
    expand(sessionOn(c, 7)).map(({ block, round, exercise }) => [block, round, exercise]),
  ).toEqual([
    [1, 1, 'pushup'],
    [1, 1, 'plank'],
    [1, 1, 'rest'],
    [1, 2, 'pushup'],
    [1, 2, 'plank'],
  ]);
  const twoDays = challenge(
    [{ rounds: 1, steps: [{ exercise: 'squat', goal: reps(10), test: true }] }],
    { days: 2 },
  );
  expect(sessionOn(twoDays, 1)[0].steps[0].goal).toEqual(reps(10));
  expect(sessionOn(twoDays, 2)[0].steps[0].goal).toEqual(MAX);
});

it.each([
  ['up', [2, 4, 6], [15, 20, 25]],
  ['down', [6, 4, 2], [25, 20, 15]],
  ['updown', [2, 4, 6, 4, 2], [15, 20, 25, 20, 15]],
] as const)(
  'resolves %s from each first rung and climb, a Same hold fixed, resting between exercises and rungs',
  (shape, pushups, holds) => {
    const c = challenge(
      ladderPart({
        shape,
        top: 3,
        exercises: [
          { exercise: 'pushup', goal: { type: 'reps', n: 2, climb: 2 } },
          { exercise: 'plank', goal: { type: 'seconds', n: 15, climb: 5 } },
          exerciseSet('wall-sit', 30),
        ],
        restBetweenExercises: 5,
        restBetweenRungs: 20,
      }),
    );
    const resolved = sessionOn(c, 7);
    const flat = expand(resolved);
    expect(flat.filter((s) => s.exercise === 'pushup').map((s) => s.goal)).toEqual(
      pushups.map(reps),
    );
    expect(flat.filter((s) => s.exercise === 'plank').map((s) => s.goal)).toEqual(
      holds.map(seconds),
    );
    expect(flat.filter((s) => s.exercise === 'wall-sit').map((s) => s.goal)).toEqual(
      pushups.map(() => seconds(30)),
    );
    expect(
      flat.filter((s) => s.exercise === 'rest' && s.goal.type === 'seconds' && s.goal.n === 20),
    ).toHaveLength(pushups.length - 1);
    expect(
      flat.filter((s) => s.exercise === 'rest' && s.goal.type === 'seconds' && s.goal.n === 5),
    ).toHaveLength(pushups.length * 2);
    expect(resolved.every((b) => b.rounds === 1)).toBe(true);
    expect(flat.at(-1)?.exercise).toBe('wall-sit');
    expect(setsIn(sessionOn(c, 1))).toBe(setsIn(resolved));
  },
);

it('authors push-ups 1-2-3-4-5-4-3-2-1 with a 30 s wall sit at every rung as one part', () => {
  const parts = ladderPart({
    shape: 'updown',
    top: 5,
    exercises: [
      { exercise: 'pushup', goal: { type: 'reps', n: 1, climb: 1 } },
      exerciseSet('wall-sit', 30),
    ],
    restBetweenRungs: 30,
  });
  expect(parts).toHaveLength(1);
  const flat = expand(sessionOn(challenge(parts), 1));
  expect(flat.filter((s) => s.exercise === 'pushup').map((s) => s.goal)).toEqual(
    [1, 2, 3, 4, 5, 4, 3, 2, 1].map(reps),
  );
  expect(flat.filter((s) => s.exercise === 'wall-sit').map((s) => s.goal)).toEqual(
    Array.from({ length: 9 }, () => seconds(30)),
  );
  expect(flat.filter((s) => s.exercise === 'rest')).toHaveLength(8);
});

it('keeps the ladder closing rest before the next part and drops only the workout closing rest', () => {
  const parts = session(
    ladderPart({
      shape: 'up',
      top: 2,
      exercises: [{ exercise: 'pushup', goal: { type: 'reps', n: 1, climb: 1 } }],
      restBetweenRungs: 20,
    }),
    circuit({ exercises: [exerciseSet('squat', 30)] }),
  );
  expect(expand(sessionOn(challenge(parts), 1)).map((s) => [s.exercise, s.goal])).toEqual([
    ['pushup', reps(1)],
    ['rest', seconds(20)],
    ['pushup', reps(2)],
    ['rest', seconds(20)],
    ['squat', reps(30)],
  ]);
});

it('starts a ladder where you are and moves its first rung over the days, the climb staying', () => {
  const c = challenge(
    ladderPart({
      shape: 'up',
      top: 5,
      exercises: [{ exercise: 'pushup', goal: { type: 'reps', n: 5, last: 15, climb: 1 } }],
    }),
    { days: 30 },
  );
  const rungsOn = (day: number) => expand(sessionOn(c, day)).map(({ goal }) => goal);
  expect(rungsOn(1)).toEqual([5, 6, 7, 8, 9].map(reps));
  expect(rungsOn(15)).toEqual([10, 11, 12, 13, 14].map(reps));
  expect(rungsOn(30)).toEqual([15, 16, 17, 18, 19].map(reps));
});

it('tests a Same exercise in a ladder on the last day, never a climbing one', () => {
  const rows = (test: 'plank' | 'pushup') =>
    ladderPart({
      shape: 'up',
      top: 2,
      exercises: [
        {
          exercise: 'pushup',
          goal: { type: 'reps', n: 10, climb: 2 },
          ...(test === 'pushup' && { test: true as const }),
        },
        { exercise: 'plank', goal: seconds(30), ...(test === 'plank' && { test: true as const }) },
      ],
    });
  expect(() => rows('pushup')).toThrow('a climbing exercise has no test day');
  const last = expand(sessionOn(challenge(rows('plank'), { days: 3 }), 3));
  expect(last.map(({ goal }) => goal)).toEqual([reps(10), MAX, reps(12), MAX]);
});

it('climbs only in a ladder, and a ladder needs something that climbs', () => {
  expect(() =>
    challenge([
      { rounds: 3, steps: [{ exercise: 'pushup', goal: { type: 'reps', n: 5, climb: 1 } }] },
    ]),
  ).toThrow('only a ladder climbs');
  expect(() =>
    challenge([
      { ladder: { shape: 'up', top: 3 }, steps: [{ exercise: 'pushup', goal: reps(5) }] },
    ]),
  ).toThrow('a ladder needs an exercise that climbs');
});

it('allows growing daily totals in either exercise unit', () => {
  for (const row of [
    { exercise: 'pushup', goal: { type: 'reps', n: 100, last: 200 } },
    { exercise: 'plank', goal: { type: 'seconds', n: 60, last: 120 } },
  ] as const) {
    const c = challenge([{ rounds: 1, steps: [row] }], { dailyTotal: true });
    expect(sessionOn(c, 1)[0].steps[0].goal).toEqual({ type: row.goal.type, n: row.goal.n });
    expect(sessionOn(c, 7)[0].steps[0].goal).toEqual({ type: row.goal.type, n: row.goal.last });
  }
});

it('explains when growth cannot reach both endpoints before the challenge or test ends', () => {
  const parts: Parts = [
    { rounds: 1, steps: [{ exercise: 'pushup', goal: { type: 'reps', n: 10, last: 20 } }] },
  ];
  expect(() => challenge(parts, { days: 1 })).toThrow('growth needs at least 2 training days');
  expect(() =>
    challenge(
      [
        {
          rounds: 1,
          steps: [{ exercise: 'pushup', goal: { type: 'reps', n: 10, last: 20 }, test: true }],
        },
      ],
      { days: 2 },
    ),
  ).toThrow('growth needs at least 2 training days before any test');
});
