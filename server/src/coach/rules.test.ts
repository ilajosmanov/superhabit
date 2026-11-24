import { describe, expect, it } from 'vite-plus/test';

import { daysFrom, each, ran } from './__fixtures__/ran';
import { TODAY, TURNED_45, TWO_MONTHS } from './__fixtures__/two-months';
import { digest, type Training } from './digest';
import type { NextRequest } from './prompt';
import { reviewProblems, tooLittle, tooMuch } from './rules';
import { unitOf } from '@/challenges/builder';
import { ONE_GO } from '@/challenges/one-go';
import type { LeaveReason } from '@/challenges/leave-reason';
import type { Suggestion } from '@/coach/challenge';
import type { Review } from '@/coach/review';
import type { ExerciseId } from '@/exercises/registry';

type Planned = Pick<NextRequest, 'month' | 'profile'>;
const request: Planned = {
  month: digest(TWO_MONTHS, TODAY),
  profile: { goal: 'stronger', daysAWeek: 5, minutes: 20, avoid: [] },
};

const line = (exercise: ExerciseId, text: string): Review['same'][number] => ({
  exercise,
  text,
  chart: 'none',
});
const rounds = (
  name: string,
  count: number,
  steps: { exercise: ExerciseId; amount: number; growTo?: number; test?: boolean }[],
  rest = 60,
): Suggestion => ({
  name,
  days: 30,
  plan: {
    shape: 'rounds',
    rounds: count,
    steps: steps.map(({ exercise, amount, growTo, test }) => ({
      exercise,
      amount,
      growTo: growTo ?? null,
      test: test ?? false,
    })),
  },
  rest,
  why: 'One change.',
});
const review: Review = {
  summary: 'You trained 21 days, all on weekdays.',
  shape: 'Push-ups and plank reach further.',
  stronger: [
    line('pushup', 'Your test went from 14 to 19 push-ups.'),
    line('plank', 'Your test went from 60 to 85 seconds.'),
  ],
  same: [line('squat', 'You did 25 in every set.')],
  weaker: [line('lunge', '8 of your 12 lunge sets stopped short.')],
  focus: 'Lighter lunges',
  remember: 'Lunges felt too hard. Push-ups and plank keep going up.',
};
const lighter = rounds('Lunges, lighter', 3, [{ exercise: 'lunge', amount: 10 }]);
const suggesting = (...suggestions: Suggestion[]) => tooMuch(request, { suggestions });
const little = (...suggestions: Suggestion[]) => tooLittle(request, { suggestions });

describe('reviewProblems', () => {
  it('refuses gym and data words in any form, in every text the person reads', () => {
    expect(reviewProblems(review)).toEqual([]);
    expect(
      reviewProblems({
        ...review,
        summary: 'Your volumes plateaued, so the metrics show 10% more intensities and loads.',
        shape: 'Same load.',
        same: [line('squat', 'A percentage of your tempos.')],
        focus: 'Capacity',
        remember: 'Plateaus bother them.',
      }),
    ).toEqual([
      'says "volumes"',
      'says "plateaued"',
      'says "metrics"',
      'says "%"',
      'says "intensities"',
      'says "loads"',
      'says "load"',
      'says "percentage"',
      'says "tempos"',
      'says "Capacity"',
      'says "Plateaus"',
    ]);
  });
});

describe('reviewProblems on a word in another script', () => {
  it('refuses a text where the model slipped in a word that is not written in Latin letters', () => {
    expect(
      reviewProblems({
        ...review,
        summary: 'You trained 21 days, 비교 all on weekdays.',
        same: [line('squat', 'Naïve café squats, 25 in every set.')],
        focus: 'Legs 空',
      }),
    ).toEqual(['says "비교"', 'says "空"']);
  });
});

describe('tooMuch', () => {
  it('passes suggestions that lower what was too hard', () => {
    expect(suggesting(lighter)).toEqual([]);
  });

  it('refuses gym and data words in the suggestions too', () => {
    expect(suggesting({ ...lighter, name: 'Volume week', why: 'Less load.' })).toEqual([
      'says "Volume"',
      'says "load"',
    ]);
  });

  it('refuses a challenge shorter than the month', () => {
    expect(suggesting({ ...lighter, days: 14 })).toEqual([
      '"Lunges, lighter" lasts 14 days, every challenge lasts 30',
    ]);
  });

  it('refuses a day that grows by more than a fifth, as more rounds do, without a test to go by', () => {
    expect(
      suggesting(
        rounds('Basics, more rounds', 5, [
          { exercise: 'squat', amount: 25 },
          { exercise: 'pushup', amount: 12 },
        ]),
      ),
    ).toEqual([
      '"Basics, more rounds" asks 125 squat in a day, more than 90, a fifth above the 75 asked of them in a day',
      '"Basics, more rounds" asks 60 pushup in a day, more than 43, a fifth above the 36 asked of them in a day',
    ]);
  });

  it('counts an exercise in two challenges as one day: both are done on the same days', () => {
    const basics = rounds('Basics again', 3, [
      { exercise: 'squat', amount: 25 },
      { exercise: 'pushup', amount: 12 },
    ]);
    expect(suggesting(basics)).toEqual([]);
    expect(suggesting(basics, rounds('Squats', 3, [{ exercise: 'squat', amount: 25 }]))).toEqual([
      '"Basics again" and "Squats" ask 150 squat in a day together, more than 90, a fifth above the 75 asked of them in a day',
    ]);
  });

  it('lets a plank tested at 85 this month grow to two thirds of it, past a fifth above the 45 they did', () => {
    const plank = (amount: number, growTo: number, count = 1) =>
      rounds('Longer plank', count, [{ exercise: 'plank', amount, growTo }]);
    expect(suggesting(plank(50, 57))).toEqual([]);
    expect(suggesting(plank(50, 58))).toEqual([
      '"Longer plank" asks 58 plank in one set, more than 57, two thirds of their latest test of 85, rounded up',
    ]);
    expect(suggesting(plank(45, 50, 2))).toEqual([
      '"Longer plank" asks 100 plank in a day, more than 57, the 45 asked of them in a day raised as much as one set may after their test of 85',
    ]);
  });

  it('lets one exercise they have not trained in, with no history to measure, but not two', () => {
    const bridges = rounds('Bridges', 3, [{ exercise: 'glute-bridge', amount: 15 }]);
    expect(suggesting(bridges)).toEqual([]);
    expect(
      suggesting(bridges, rounds('Wall sit', 1, [{ exercise: 'wall-sit', amount: 30 }])),
    ).toEqual([
      'the plan brings in 2 exercises they have not trained (glute-bridge, wall-sit), at most 1',
    ]);
  });

  it('refuses lunges they left as too hard at 12, suggested at 11 growing to 20', () => {
    expect(
      suggesting({
        ...rounds('Lunges again', 3, [{ exercise: 'lunge', amount: 11, growTo: 20 }]),
        days: 30,
      }),
    ).toEqual([
      '"Lunges again" asks 20 lunge in one set, more than 14, a fifth above the 12 asked of them in one set',
      '"Lunges again" asks 20 lunge in one set, more than 11, they left "Leg week" as too hard at 12',
      '"Lunges again" asks 20 lunge in one set, more than 12, what "Leg week" asked, which felt mostly hard',
    ]);
  });

  it('refuses raising what felt mostly hard, even by a small step', () => {
    const bored = {
      ...request,
      month: {
        ...request.month,
        challenges: request.month.challenges.map((challenge) => ({
          ...challenge,
          leftBecause: null,
        })),
      },
    };
    expect(
      tooMuch(bored, {
        suggestions: [rounds('Lunges, one more', 3, [{ exercise: 'lunge', amount: 13 }])],
      }),
    ).toEqual([
      '"Lunges, one more" asks 13 lunge in one set, more than 12, what "Leg week" asked, which felt mostly hard',
    ]);
  });

  it('refuses challenges that together take far longer than their minutes, though each fits alone', () => {
    const short: typeof request = { ...request, profile: { ...request.profile, minutes: 10 } };
    const basics = rounds('Basics again', 3, [
      { exercise: 'squat', amount: 25 },
      { exercise: 'pushup', amount: 12 },
    ]);
    const bridges = rounds('Bridges', 3, [{ exercise: 'glute-bridge', amount: 15 }]);
    expect(tooMuch(short, { suggestions: [basics] })).toEqual([]);
    expect(tooMuch(short, { suggestions: [bridges] })).toEqual([]);
    expect(tooMuch(short, { suggestions: [basics, bridges] })).toEqual([
      'all the challenges together take about 14 minutes a day, not 10',
    ]);
  });
});

describe('the rules after a month of Basics and two small one-offs the day before', () => {
  const turned45: Pick<NextRequest, 'month' | 'profile'> = {
    month: digest(TURNED_45, TODAY),
    profile: { goal: 'stronger', daysAWeek: 3, minutes: 20, avoid: [] },
  };
  const checkIn = (name: string, exercise: ExerciseId, amount: number): Suggestion => ({
    ...rounds(name, 1, []),
    plan: { shape: 'rounds', rounds: 1, steps: [{ exercise, amount, growTo: null, test: true }] },
  });

  it('measures each exercise from the challenge they trained it in most, not from a one-off', () => {
    expect(
      tooMuch(turned45, {
        suggestions: [
          rounds('Basics, one more push-up', 3, [
            { exercise: 'squat', amount: 25 },
            { exercise: 'pushup', amount: 13 },
          ]),
        ],
      }),
    ).toEqual([]);
  });

  it('refuses check-ins far below what they do comfortably, with no reason in their month', () => {
    expect(
      tooLittle(turned45, {
        suggestions: [
          rounds('Easier lunges', 3, [{ exercise: 'lunge', amount: 10 }]),
          checkIn('Push-up check-in', 'pushup', 5),
          checkIn('Plank check-in', 'plank', 20),
        ],
      }),
    ).toEqual([
      '"Push-up check-in" asks 5 pushup in one set at most, under half their latest test of 19, and nothing in their month calls for that little',
      '"Push-up check-in" asks 5 pushup in a day, below half the 36 asked of them, and nothing in their month calls for going that low',
      '"Plank check-in" asks 20 plank in one set at most, under half their latest test of 85, and nothing in their month calls for that little',
      '"Plank check-in" asks 20 plank in a day, below half the 45 asked of them, and nothing in their month calls for going that low',
      'pushup starts at 5, below the 12 they last reached: start there or higher',
      'plank starts at 20, below the 45 they last reached: start there or higher',
      'all the challenges together take about 5 of their 20 minutes: bring the day to at least 10 with more rounds of what they keep, an exercise from the 30 days before, or one new exercise at an easy start',
    ]);
  });

  it('refuses squats that start again below the 25 they last reached, and lets them start there and grow', () => {
    expect(
      little(rounds('Squats again', 3, [{ exercise: 'squat', amount: 20, growTo: 26 }])),
    ).toEqual([
      'squat starts at 20, below the 25 they last reached: start there or higher',
      'all the challenges together take about 6 of their 20 minutes: bring the day to at least 10 with more rounds of what they keep, an exercise from the 30 days before, or one new exercise at an easy start',
    ]);
    expect(little(rounds('Squats on', 3, [{ exercise: 'squat', amount: 25, growTo: 28 }]))).toEqual(
      [
        'all the challenges together take about 7 of their 20 minutes: bring the day to at least 10 with more rounds of what they keep, an exercise from the 30 days before, or one new exercise at an easy start',
      ],
    );
  });

  it('lets lunges start below what they were asked after they left them as too hard', () => {
    expect(
      tooLittle(turned45, {
        suggestions: [rounds('Lunges, lighter', 3, [{ exercise: 'lunge', amount: 8 }])],
      }),
    ).toEqual([
      'all the challenges together take about 4 of their 20 minutes: bring the day to at least 10 with more rounds of what they keep, an exercise from the 30 days before, or one new exercise at an easy start',
    ]);
  });

  it('refuses a plank cut into sets under half of the 85 they just tested, though the day adds up the same', () => {
    expect(
      little(
        rounds('Basics with plank', 3, [
          { exercise: 'squat', amount: 25 },
          { exercise: 'pushup', amount: 12 },
          { exercise: 'plank', amount: 15 },
        ]),
      ),
    ).toEqual([
      '"Basics with plank" asks 15 plank in one set at most, under half their latest test of 85, and nothing in their month calls for that little',
      'all the challenges together take about 9 of their 20 minutes: bring the day to at least 10 with more rounds of what they keep, an exercise from the 30 days before, or one new exercise at an easy start',
    ]);
  });

  it('refuses their main training cut to one round of three, though every set stays as big', () => {
    expect(
      little(
        rounds('Basics, one round', 1, [
          { exercise: 'squat', amount: 25 },
          { exercise: 'pushup', amount: 12 },
        ]),
        rounds('Bridges', 3, [{ exercise: 'glute-bridge', amount: 20 }]),
        rounds('Plank', 1, [{ exercise: 'plank', amount: 45 }]),
      ),
    ).toEqual([
      '"Basics, one round" asks 25 squat in a day, below half the 75 asked of them, and nothing in their month calls for going that low',
      '"Basics, one round" asks 12 pushup in a day, below half the 36 asked of them, and nothing in their month calls for going that low',
    ]);
  });

  it('asks for the lunges the look back called weaker when the plan leaves them out, unless they avoid them', () => {
    const basics = rounds('Basics', 3, [
      { exercise: 'squat', amount: 25 },
      { exercise: 'pushup', amount: 12 },
    ]);
    const plank = rounds('Plank', 1, [{ exercise: 'plank', amount: 45 }]);
    const bridges = rounds('Bridges', 3, [{ exercise: 'glute-bridge', amount: 15 }]);
    const stayed = {
      ...request.month,
      challenges: request.month.challenges.map((challenge) => ({
        ...challenge,
        leftOn: null,
        leftBecause: null,
      })),
    };
    const weakerLunges = { ...request, month: stayed, review: { weaker: ['lunge' as const] } };
    expect(tooLittle(weakerLunges, { suggestions: [basics, plank, bridges] })).toEqual([
      'the look back said lunge went worse, and the plan has no lunge: give it a challenge they can finish',
    ]);
    expect(tooLittle(weakerLunges, { suggestions: [basics, plank, bridges, lighter] })).toEqual([]);
    const avoided = { ...weakerLunges, profile: { ...request.profile, avoid: ['lunge' as const] } };
    expect(tooLittle(avoided, { suggestions: [basics, plank, bridges] })).toEqual([]);
    const leftLunges = { ...weakerLunges, month: request.month };
    expect(
      tooLittle(leftLunges, { suggestions: [basics, plank, bridges] }).filter((problem) =>
        problem.includes('look back'),
      ),
    ).toEqual([]);
  });

  it('asks for a new exercise when the plan fills under half their 20 minutes, unless one is there or the goal is a habit', () => {
    const basics = rounds('Basics', 3, [
      { exercise: 'squat', amount: 25 },
      { exercise: 'pushup', amount: 12 },
    ]);
    const plank = rounds('Plank', 1, [{ exercise: 'plank', amount: 45 }]);
    const bridges = rounds('Bridges', 2, [{ exercise: 'glute-bridge', amount: 10 }], 30);
    expect(tooLittle(request, { suggestions: [basics, plank] })).toEqual([
      'all the challenges together take about 9 of their 20 minutes: bring the day to at least 10 with more rounds of what they keep, an exercise from the 30 days before, or one new exercise at an easy start',
    ]);
    expect(tooLittle(request, { suggestions: [basics, plank, bridges] })).toEqual([]);
    const habit: Planned = { ...request, profile: { ...request.profile, goal: 'habit' } };
    expect(tooLittle(habit, { suggestions: [basics, plank] })).toEqual([]);
  });

  it('lets an exercise go far below when their month gives a reason', () => {
    expect(
      tooMuch(turned45, {
        suggestions: [rounds('Lunges, half', 3, [{ exercise: 'lunge', amount: 5 }])],
      }),
    ).toEqual([]);
    const noTime: LeaveReason = 'no_time';
    const leftForTime = {
      ...turned45,
      month: {
        ...turned45.month,
        challenges: turned45.month.challenges.map((challenge) => ({
          ...challenge,
          leftBecause: challenge.leftBecause && noTime,
        })),
      },
    };
    expect(
      tooMuch(leftForTime, { suggestions: [checkIn('Push-up check-in', 'pushup', 5)] }),
    ).toEqual([]);
    const longRests: Pick<NextRequest, 'month' | 'profile'> = {
      month: {
        ...turned45.month,
        challenges: turned45.month.challenges.map((challenge) =>
          challenge.name === 'Basics, more push-ups'
            ? {
                ...challenge,
                plan: [
                  {
                    steps: [
                      { exercise: 'squat', goal: { type: 'reps', n: 25 } },
                      { exercise: 'pushup', goal: { type: 'reps', n: 12 } },
                      { exercise: 'rest', goal: { type: 'seconds', n: 300 } },
                    ],
                    rounds: 3,
                  },
                ],
              }
            : challenge,
        ),
      },
      profile: { ...turned45.profile, minutes: 10 },
    };
    expect(tooMuch(longRests, { suggestions: [checkIn('Push-up check-in', 'pushup', 5)] })).toEqual(
      [],
    );
  });
});

const ofMonth = (training: Training): Planned => ({
  month: digest(training, TODAY),
  profile: { goal: 'stronger', daysAWeek: 5, minutes: 20, avoid: [] },
});
const logged = (exercise: ExerciseId, n: number, goal: object = { type: unitOf(exercise), n }) =>
  unitOf(exercise) === 'seconds'
    ? { exercise, goal, heldMs: n * 1000 }
    : { exercise, goal, reps: n };
const trainedFor = (exercise: ExerciseId, n: number, count: number) => ({
  plan: [{ steps: [{ exercise, goal: { type: unitOf(exercise), n } }], rounds: count }],
  on: each(
    daysFrom('2026-11-01', 10),
    Array.from({ length: count }, () => logged(exercise, n)),
  ),
});
const testOf = (exercise: ExerciseId, n: number) => ({
  plan: [{ steps: [{ exercise, goal: { type: 'max' } }], rounds: 1 }],
  on: { '2026-11-20': [logged(exercise, n, { type: 'max' })] },
});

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

describe('tooMuch, one day of all the challenges together', () => {
  it('adds the challenges up day by day, not each one at its peak', () => {
    const squats = trainedFor('squat', 25, 1);
    const short = { '2026-11-01': [logged('squat', 20, { type: 'reps', n: 25 })] };
    expect(
      tooMuch(ofMonth(ran({ squats: { ...squats, on: { ...squats.on, ...short } } })), {
        suggestions: [
          rounds('Test', 1, [{ exercise: 'squat', amount: 11, test: true }]),
          rounds('Growing', 1, [{ exercise: 'squat', amount: 5, growTo: 20 }]),
        ],
      }),
    ).toEqual([]);
  });

  it('fits the longest day of all the challenges into their minutes', () => {
    const short: Planned = {
      ...ofMonth(ran({ wallSits: trainedFor('wall-sit', 250, 3) })),
      profile: { ...request.profile, minutes: 10 },
    };
    expect(
      tooMuch(short, {
        suggestions: [
          rounds('Held', 2, [{ exercise: 'wall-sit', amount: 300, test: true }], 0),
          rounds('Growing', 1, [{ exercise: 'wall-sit', amount: 10, growTo: 151 }], 0),
        ],
      }),
    ).toEqual([]);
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

describe('tooLittle', () => {
  const little = (month: Planned, ...suggestions: Suggestion[]) =>
    tooLittle(month, { suggestions });
  const goal = (month: Planned, goal: Planned['profile']['goal']): Planned => ({
    ...month,
    profile: { ...month.profile, goal },
  });

  it('holds only the goal "stronger" to half of a test', () => {
    const month = ofMonth(
      ran({ pushups: trainedFor('pushup', 10, 3), test: testOf('pushup', 25) }),
    );
    const sets = rounds('Push-ups', 3, [{ exercise: 'pushup', amount: 10 }]);
    expect(little(goal(month, 'habit'), sets)).toEqual([]);
    expect(little(goal(month, 'endurance'), sets)).not.toContain(
      '"Push-ups" asks 10 pushup in one set at most, under half their latest test of 25, and nothing in their month calls for that little',
    );
    expect(little(month, sets)).toContain(
      '"Push-ups" asks 10 pushup in one set at most, under half their latest test of 25, and nothing in their month calls for that little',
    );
  });

  it('starts again from the goal of the last day they trained, not the month’s highest', () => {
    const month = goal(
      ofMonth(
        ran({
          pushups: {
            plan: [{ steps: [{ exercise: 'pushup', goal: { type: 'reps', n: 15 } }], rounds: 3 }],
            on: {
              ...each(
                daysFrom('2026-11-01', 3),
                Array.from({ length: 3 }, () => logged('pushup', 15)),
              ),
              ...each(
                daysFrom('2026-11-04', 3),
                Array.from({ length: 3 }, () => logged('pushup', 10)),
              ),
            },
          },
        }),
      ),
      'habit',
    );
    expect(little(month, rounds('Push-ups', 3, [{ exercise: 'pushup', amount: 10 }]))).toEqual([]);
    expect(little(month, rounds('Push-ups', 5, [{ exercise: 'pushup', amount: 5 }]))).toEqual([
      'pushup starts at 5, below the 10 they last reached: start there or higher',
    ]);
  });

  it('asks a plan under half their minutes for more only when an exercise they do not avoid is left to add', () => {
    const fives = ran({
      pushups: {
        plan: [{ steps: [{ exercise: 'pushup', goal: { type: 'reps', n: 5 } }], rounds: 1 }],
        on: each(daysFrom('2026-11-01', 3), [logged('pushup', 5)]),
      },
    });
    const onlyPushups: Planned = {
      month: digest(fives, TODAY),
      profile: {
        goal: 'stronger',
        daysAWeek: 3,
        minutes: 10,
        avoid: ONE_GO.filter((exercise) => exercise !== 'pushup'),
      },
    };
    const one = rounds('Push-ups', 1, [{ exercise: 'pushup', amount: 5 }]);
    expect(little(onlyPushups, one)).toEqual([]);
    expect(little({ ...onlyPushups, profile: { ...onlyPushups.profile, avoid: [] } }, one)).toEqual(
      [
        'all the challenges together take about 0 of their 10 minutes: bring the day to at least 5 with more rounds of what they keep, an exercise from the 30 days before, or one new exercise at an easy start',
      ],
    );
  });
});
