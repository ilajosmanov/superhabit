import { describe, expect, it } from 'vite-plus/test';

import {
  MAX,
  defineChallenge,
  expand,
  sessionOn,
  readGoal,
  readPlan,
  readChallengePlan,
  reps,
  seconds,
  type Session,
} from './plan';

describe('readPlan', () => {
  it('reads stored rounds, reps, holds and MAX rests without changing the plan', () => {
    const stored: Session = [
      {
        steps: [
          { exercise: 'pushup', goal: reps(10) },
          { exercise: 'plank', goal: MAX },
          { exercise: 'rest', goal: MAX },
          { exercise: 'plank', goal: seconds(30) },
        ],
        rounds: 2,
      },
    ];
    expect(readPlan(JSON.parse(JSON.stringify(stored)))).toEqual(stored);
  });

  it.each(
    [
      [{ steps: [{ exercise: 'future-exercise', goal: reps(10) }], rounds: 1 }],
      [{ steps: [{ exercise: 'pushup', goal: { type: 'distance', n: 10 } }], rounds: 1 }],
      [{ steps: [{ exercise: 'pushup', goal: reps(10), future: true }], rounds: 1 }],
      [{ steps: [{ exercise: 'pushup', goal: reps(10) }], rounds: 1001 }],
    ].map((stored) => ({ stored })),
  )('returns null for a plan from a newer app: $stored', ({ stored }) => {
    expect(readPlan(stored)).toBeNull();
  });
});

const row = { exercise: 'pushup', goal: { type: 'reps', n: 10 } };
const rest = { exercise: 'rest', goal: seconds(30) };
const part = { rounds: 1, steps: [row] };
const climbing = { ...row, goal: { type: 'reps', n: 1, climb: 1 } };
const ladder = { ladder: { shape: 'up', top: 2 }, steps: [climbing] };
const hold = { exercise: 'plank', goal: seconds(30) };
const growing = { ...row, goal: { type: 'reps', n: 10, last: 20 } };

it.each([
  ['empty parts', []],
  ['unknown exercise', [{ ...part, steps: [{ ...row, exercise: 'new' }] }]],
  ['wrong hold unit', [{ ...part, steps: [{ exercise: 'plank', goal: reps(10) }] }]],
  ['wrong counted unit', [{ ...part, steps: [{ ...row, goal: seconds(10) }] }]],
  ['zero rounds', [{ ...part, rounds: 0 }]],
  ['too many sets after resolving', [{ ...ladder, ladder: { shape: 'updown', top: 101 } }]],
  ['rest first', [{ ...part, steps: [rest, row] }]],
  ['rest last', [{ ...part, steps: [row, rest] }]],
  ['adjacent rests', [{ ...part, steps: [row, rest, rest, row] }]],
  [
    'rest across parts',
    [
      { rounds: 2, steps: [row, rest] },
      { rounds: 1, steps: [rest, row] },
    ],
  ],
  ['max growth', [{ ...part, steps: [{ ...row, goal: { type: 'max', last: 20 } }] }]],
  [
    'zero growth endpoint',
    [{ ...part, steps: [{ ...row, goal: { type: 'reps', n: 10, last: 0 } }] }],
  ],
  [
    'fractional growth endpoint',
    [{ ...part, steps: [{ ...row, goal: { type: 'reps', n: 10, last: 1.5 } }] }],
  ],
  ['growth with one training day', [{ ...part, steps: [growing] }], 1],
  [
    'growth with only one scheduled training day',
    {
      type: 'scheduled',
      session: [{ ...part, steps: [growing] }],
      schedule: ['rest', 'training', 'rest'],
    },
  ],
  [
    'test with only one scheduled training day',
    {
      type: 'scheduled',
      session: [{ ...part, steps: [{ ...row, test: true }] }],
      schedule: ['rest', 'training', 'rest'],
    },
  ],
  [
    'growth and test with only two scheduled training days',
    {
      type: 'scheduled',
      session: [{ ...part, steps: [{ ...growing, test: true }] }],
      schedule: ['training', 'rest', 'training'],
    },
  ],
  ['test with one training day', [{ ...part, steps: [{ ...row, test: true }] }], 1],
  [
    'growth and test with only two training days',
    [{ ...part, steps: [{ ...growing, test: true }] }],
    2,
  ],
  ['test on a climbing exercise', [{ ...ladder, steps: [{ ...climbing, test: true }] }]],
  ['climb outside ladder', [{ ...part, steps: [climbing] }]],
  ['the old rung goal', [{ ...ladder, steps: [{ ...row, goal: { type: 'rung', step: 1 } }] }]],
  ['zero climb', [{ ...ladder, steps: [{ ...row, goal: { type: 'reps', n: 1, climb: 0 } }] }]],
  [
    'negative climb',
    [{ ...ladder, steps: [{ ...row, goal: { type: 'reps', n: 10, climb: -1 } }] }],
  ],
  [
    'fractional climb',
    [{ ...ladder, steps: [{ ...row, goal: { type: 'reps', n: 1, climb: 1.5 } }] }],
  ],
  ['Max climbing', [{ ...ladder, steps: [{ ...row, goal: { type: 'max', climb: 1 } }] }]],
  ['unknown default', [{ ...part, defaults: { taper: true } }]],
  ['ladder and rounds', [{ ...ladder, rounds: 1 }]],
  ['ladder without shape', [{ ...ladder, ladder: { top: 2 } }]],
  ['unknown ladder shape', [{ ...ladder, ladder: { shape: 'sideways', top: 2 } }]],
  ['ladder top below two', [{ ...ladder, ladder: { shape: 'up', top: 1 } }]],
  ['fractional ladder top', [{ ...ladder, ladder: { shape: 'down', top: 2.5 } }]],
  ['unbounded rest-only ladder', [{ ...ladder, ladder: { shape: 'up', top: 1e9 }, steps: [rest] }]],
  ['days above limit', [part], 366],
  ['zero days', [part], 0],
  ['calendar length', { type: 'scheduled', session: [part], schedule: ['training'] }],
  ['all rest calendar', { type: 'scheduled', session: [part], schedule: ['rest', 'rest', 'rest'] }],
  ['daily total ladder', [ladder], 3, true],
  ['a ladder where nothing climbs', [{ ...ladder, steps: [hold, row] }]],
  ['daily total rounds', [{ ...part, rounds: 2 }], 3, true],
  ['daily total multiple parts', [part, part], 3, true],
  ['daily total multiple rows', [{ ...part, steps: [row, row] }], 3, true],
  ['daily total rest', [{ ...part, steps: [row, rest, row] }], 3, true],
  ['daily total max', [{ ...part, steps: [{ ...row, goal: MAX }] }], 3, true],
  ['daily total test', [{ ...part, steps: [{ ...row, test: true }] }], 3, true],
] as const)(
  'the whole-challenge reader refuses %s',
  (_name, json, days: number = 3, dailyTotal: boolean = false) => {
    expect(readChallengePlan(json, days, dailyTotal)).toBeNull();
  },
);

it('reads authored growth, tests and ladders through the existing array and scheduled envelope', () => {
  const parts = [
    { ...part, steps: [{ ...growing, test: true }] },
    {
      ...ladder,
      defaults: { climbs: true, grows: true },
      steps: [
        { ...row, goal: { type: 'reps', n: 5, last: 9, climb: 2 } },
        climbing,
        row,
        { ...row, goal: MAX },
        { ...hold, goal: { type: 'seconds', n: 30, last: 60 }, test: true },
        rest,
      ],
    },
  ];
  expect(readChallengePlan(parts, 3, false)).toEqual({ parts });
  const schedule = ['training', 'rest', 'training', 'rest', 'training'];
  expect(readChallengePlan({ type: 'scheduled', session: parts, schedule }, 5, false)).toEqual({
    parts,
    schedule,
  });
});

it('bounds fixed goals, growth endpoints and the largest resolved rung, so every logged goal is readable', () => {
  const settings = { name: 'Bounded', days: 3, dailyTotal: false, restartOnMiss: false };
  for (const type of ['reps', 'seconds'] as const) {
    const exercise = type === 'seconds' ? 'plank' : 'pushup';
    for (const goal of [
      { type, n: 10_001 },
      { type, n: 10, last: 10_001 },
    ]) {
      const parts = [{ rounds: 1, steps: [{ exercise, goal }] }];
      expect(readChallengePlan(parts, 3, false)).toBeNull();
      expect(() =>
        defineChallenge({ ...settings, parts: [{ rounds: 1, steps: [{ exercise, goal }] }] }),
      ).toThrow();
    }
  }
  // The top rung is the first rung's last day plus the climb on every rung after the first.
  const ladderOf = (goal: { type: 'reps'; n: number; last?: number; climb: number }) =>
    [{ ladder: { shape: 'up', top: 3 }, steps: [{ exercise: 'pushup', goal }] }] as const;
  for (const goal of [
    { type: 'reps', n: 9999, climb: 1 },
    { type: 'reps', n: 10, last: 9999, climb: 1 },
    { type: 'reps', n: 1, climb: 5e15 },
  ] as const) {
    expect(readChallengePlan(ladderOf(goal), 3, false)).toBeNull();
    expect(() => defineChallenge({ ...settings, parts: ladderOf(goal) })).toThrow();
  }
  const c = defineChallenge({
    ...settings,
    parts: ladderOf({ type: 'reps', n: 10, last: 9998, climb: 1 }),
  });
  expect(expand(sessionOn(c, 3)).map((s) => readGoal(s.goal))).toEqual(
    [9998, 9999, 10000].map(reps),
  );
});
