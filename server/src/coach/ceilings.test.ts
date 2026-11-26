import { describe, expect, it } from 'vite-plus/test';

import { crossed } from './__fixtures__/crossed';
import { logged, ofMonth, rounds, testOf, trainedFor, type Planned } from './__fixtures__/plans';
import { daysFrom, each, ran } from './__fixtures__/ran';
import { tooLittle, tooMuch } from './rules';
import type { ExerciseId } from '@/exercises/registry';

describe('tooMuch, the ceiling a test lifts', () => {
  const asking = (month: Planned, exercise: ExerciseId, amount: number, count = 1) =>
    tooMuch(month, { suggestions: [rounds('Up', count, [{ exercise, amount }])] });

  it('allows exactly two thirds of the test, rounded up, when that does not divide evenly', () => {
    const pushups = ofMonth(
      ran({ pushups: trainedFor('pushup', 11, 1), test: testOf('pushup', 22) }),
    );
    expect(asking(pushups, 'pushup', 15)).toEqual([]);
    expect(asking(pushups, 'pushup', 16)).toEqual([
      '"Up" asks 16 pushup in one set, more than 15, two thirds of their latest test of 22, rounded up',
    ]);
    const plank = ofMonth(ran({ plank: trainedFor('plank', 45, 1), test: testOf('plank', 94) }));
    expect(asking(plank, 'plank', 63)).toEqual([]);
  });

  it('raises the day as much as the set, counting whole reps', () => {
    const pushups = ofMonth(
      ran({ pushups: trainedFor('pushup', 7, 3), test: testOf('pushup', 25) }),
    );
    expect(asking(pushups, 'pushup', 17, 3)).toEqual([]);
    expect(asking(pushups, 'pushup', 13, 4)).toEqual([
      '"Up" asks 52 pushup in a day, more than 51, the 21 asked of them in a day raised as much as one set may after their test of 25',
    ]);
  });

  it('caps a set by a test of this month when nothing asked a set before', () => {
    const daily = ofMonth(
      ran({
        daily: {
          plan: [{ steps: [{ exercise: 'pushup', goal: { type: 'reps', n: 100 } }], rounds: 1 }],
          dailyTotal: true,
          on: each(
            daysFrom('2026-11-01', 10),
            Array.from({ length: 4 }, () => logged('pushup', 25, { type: 'reps', n: 100 })),
          ),
        },
        test: testOf('pushup', 60),
      }),
    );
    expect(asking(daily, 'pushup', 100)).toEqual([
      '"Up" asks 100 pushup in one set, more than 40, two thirds of their latest test of 60, rounded up',
    ]);
    const onlyTests = ofMonth(ran({ test: testOf('pushup', 30) }));
    expect(asking(onlyTests, 'pushup', 20)).toEqual([]);
    expect(asking(onlyTests, 'pushup', 21)).toEqual([
      '"Up" asks 21 pushup in one set, more than 20, two thirds of their latest test of 30, rounded up',
    ]);
  });
});

describe('tooMuch on what the month asked', () => {
  const pushups = (n: number) => logged('pushup', n);

  it('carries two challenges done on the same days forward unchanged', () => {
    const month = ofMonth(
      ran({
        basics: {
          plan: [{ steps: [{ exercise: 'pushup', goal: { type: 'reps', n: 10 } }], rounds: 3 }],
          on: each(daysFrom('2026-11-01', 12), [pushups(10), pushups(10), pushups(10)]),
        },
        finisher: {
          plan: [{ steps: [{ exercise: 'pushup', goal: { type: 'reps', n: 15 } }], rounds: 1 }],
          on: each(daysFrom('2026-11-01', 10), [pushups(15)]),
        },
      }),
    );
    expect(
      tooMuch(month, {
        suggestions: [
          rounds('Basics', 3, [{ exercise: 'pushup', amount: 10 }]),
          rounds('Push-up finisher', 1, [{ exercise: 'pushup', amount: 15 }]),
        ],
      }),
    ).toEqual([]);
  });

  it('starts a growing challenge from the goal they last reached, though they skipped most days', () => {
    const month = ofMonth(
      ran({
        squats: {
          plan: [
            { steps: [{ exercise: 'squat', goal: { type: 'reps', n: 10, last: 30 } }], rounds: 1 },
          ],
          on: {
            '2026-10-25': [{ exercise: 'squat', goal: { type: 'reps', n: 10 }, reps: 10 }],
            '2026-10-26': [{ exercise: 'squat', goal: { type: 'reps', n: 11 }, reps: 11 }],
            '2026-11-23': [{ exercise: 'squat', goal: { type: 'reps', n: 30 }, reps: 30 }],
          },
        },
      }),
    );
    expect(
      tooMuch(month, {
        suggestions: [rounds('Squats', 1, [{ exercise: 'squat', amount: 30 }])],
      }),
    ).toEqual([]);
  });

  it('lets a plank left as too hard at the shortest hold stay there, and nothing longer', () => {
    const month = ofMonth(
      ran({
        plank: {
          plan: [{ steps: [{ exercise: 'plank', goal: { type: 'seconds', n: 10 } }], rounds: 1 }],
          left: { on: '2026-11-20', because: 'too_hard' },
          on: each(daysFrom('2026-11-17', 3), [
            { exercise: 'plank', goal: { type: 'seconds', n: 10 }, heldMs: 8000 },
          ]),
        },
      }),
    );
    const plank = (amount: number, count: number) =>
      tooMuch(month, {
        suggestions: [rounds('Plank', count, [{ exercise: 'plank', amount }])],
      });
    expect(plank(10, 1)).toEqual([]);
    expect(plank(10, 2)).toEqual([
      '"Plank" asks 20 plank in a day, more than 12, a fifth above the 10 asked of them in a day',
      '"Plank" asks 20 plank in a day, more than 10, they left "plank" as too hard at 10',
    ]);
  });
});

describe('tooMuch never shuts every plan out', () => {
  it('lets a first month of three tests of 5 push-ups start at the builder’s smallest set of 5', () => {
    const month = ofMonth(
      ran({
        tests: {
          plan: [{ steps: [{ exercise: 'pushup', goal: { type: 'max' } }], rounds: 1 }],
          on: each(daysFrom('2026-11-01', 3, 7), [logged('pushup', 5, { type: 'max' })]),
        },
      }),
    );
    expect(
      tooMuch(month, { suggestions: [rounds('Push-ups', 1, [{ exercise: 'pushup', amount: 5 }])] }),
    ).toEqual([]);
    expect(
      tooMuch(month, { suggestions: [rounds('Push-ups', 3, [{ exercise: 'pushup', amount: 5 }])] }),
    ).toEqual([]);
  });

  it('does not take a try of a daily total for the goal their sets last reached', () => {
    const both = ofMonth(
      ran({
        basics: trainedFor('pushup', 10, 3),
        daily: {
          plan: [{ steps: [{ exercise: 'pushup', goal: { type: 'reps', n: 100 } }], rounds: 1 }],
          dailyTotal: true,
          on: each(
            daysFrom('2026-11-01', 10),
            Array.from({ length: 4 }, () => logged('pushup', 25, { type: 'reps', n: 100 })),
          ),
        },
      }),
    );
    expect(
      tooLittle(both, {
        suggestions: [rounds('Basics', 3, [{ exercise: 'pushup', amount: 10 }])],
      }).filter((problem) => problem.includes('starts at')),
    ).toEqual([]);
  });

  it('lets a test lift the day of a daily total along with its set', () => {
    const month = ofMonth(
      ran({
        daily: { ...trainedFor('pushup', 20, 1), dailyTotal: true },
        test: testOf('pushup', 50),
      }),
    );
    const one = (amount: number) =>
      tooMuch(month, { suggestions: [rounds('Up', 1, [{ exercise: 'pushup', amount }])] });
    expect(one(34)).toEqual([]);
    expect(one(35)).toEqual([
      '"Up" asks 35 pushup in one set, more than 34, two thirds of their latest test of 50, rounded up',
    ]);
  });

  it('lets them carry their main training forward though a short climb with the same exercise was left as too hard', () => {
    const month = ofMonth(
      ran({
        basics: trainedFor('pushup', 15, 3),
        climb: {
          plan: [{ steps: [{ exercise: 'pushup', goal: { type: 'reps', n: 6 } }], rounds: 1 }],
          left: { on: '2026-11-12', because: 'too_hard' },
          on: each(daysFrom('2026-11-10', 2), [logged('pushup', 6)]),
        },
      }),
    );
    const basics = (amount: number) =>
      tooMuch(month, { suggestions: [rounds('Basics', 3, [{ exercise: 'pushup', amount }])] });
    expect(basics(15)).toEqual([]);
    expect(basics(16)).toEqual([
      '"Basics" asks 16 pushup in one set, more than 15, what "basics" asked of them, which they did not leave',
    ]);
  });

  it('counts the days of all the challenges on the training days the phone will give them', () => {
    const twice: Planned = {
      ...ofMonth(ran({ pushups: trainedFor('pushup', 20, 1) })),
      profile: { goal: 'stronger', daysAWeek: 2, minutes: 20, avoid: [] },
    };
    expect(
      tooMuch(twice, {
        suggestions: [
          rounds('Test', 1, [
            { exercise: 'pushup', amount: 6, test: true },
            { exercise: 'pushup', amount: 7, test: true },
          ]),
          rounds('Growing', 1, [{ exercise: 'pushup', amount: 5, growTo: 12 }]),
        ],
      }),
    ).toEqual([]);
  });
});

describe('tooMuch on an exercise with nothing asked of it', () => {
  const one = (month: Planned, exercise: ExerciseId, amount: number, count = 1) =>
    tooMuch(month, { suggestions: [rounds('Up', count, [{ exercise, amount }])] });

  it('measures a set of a daily total from a fifth above their biggest try', () => {
    const daily = ofMonth(
      ran({
        daily: {
          plan: [{ steps: [{ exercise: 'pushup', goal: { type: 'reps', n: 100 } }], rounds: 1 }],
          dailyTotal: true,
          on: each(daysFrom('2026-11-01', 10), [
            logged('pushup', 60, { type: 'reps', n: 100 }),
            logged('pushup', 40, { type: 'reps', n: 100 }),
          ]),
        },
      }),
    );
    expect(one(daily, 'pushup', 72)).toEqual([]);
    expect(one(daily, 'pushup', 120)).toEqual([
      '"Up" asks 120 pushup in one set, more than 72, a fifth above the 60 they did in one set',
    ]);
  });

  it('gives a month of only tests a day of three sets at two thirds of the test', () => {
    const onlyTests = ofMonth(ran({ test: testOf('pushup', 30) }));
    expect(one(onlyTests, 'pushup', 20, 3)).toEqual([]);
    expect(one(onlyTests, 'pushup', 20, 4)).toEqual([
      '"Up" asks 80 pushup in a day, more than 60, 3 sets as big as one set may be',
    ]);
  });

  it('starts an exercise new to them easy: one set of at most 15 reps or 30 seconds, three of them a day', () => {
    const month = ofMonth(ran({ pushups: trainedFor('pushup', 10, 3) }));
    expect(one(month, 'wall-sit', 30, 3)).toEqual([]);
    expect(one(month, 'wall-sit', 60, 3)).toEqual([
      '"Up" asks 60 wall-sit in one set, more than 30, an easy start for an exercise with nothing to measure it by',
    ]);
    expect(one(month, 'glute-bridge', 15, 4)).toEqual([
      '"Up" asks 60 glute-bridge in a day, more than 45, 3 sets as big as one set may be',
    ]);
  });
});

describe('an exercise only a challenge they left asked for', () => {
  const burpees = crossed('burpees left as too hard before a single set');
  const easy = (amount: number) =>
    tooMuch(burpees, {
      suggestions: [
        rounds('Squats', 3, [{ exercise: 'squat', amount: 20 }]),
        rounds('Easy burpees', 1, [{ exercise: 'burpee', amount }], 0),
      ],
    });

  it('takes burpees under the 10 they left as too hard', () => {
    expect(easy(9)).toEqual([]);
    expect(easy(10)).toEqual([
      '"Easy burpees" asks 10 burpee in one set, more than 9, they left "blast" as too hard at 10',
    ]);
  });
});
