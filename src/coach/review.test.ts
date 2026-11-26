import { describe, expect, it } from 'vite-plus/test';

import type { Month } from './month';
import { readReport } from './report';
import { chartFor, groupsFor, reviewOf, type Review } from './review';

const numbers = {
  sets: 12,
  total: 240,
  totalBefore: 200,
  best: 25,
  bestBefore: 25,
  limitSet: null,
  missedGoals: 0,
  tests: [],
  days: [
    { day: '2026-11-20', best: 25, reached: [true, true, true] },
    { day: '2026-11-21', best: 25, reached: [true, true, true] },
  ],
};
const shortOf = (short: number, of: number) => [
  {
    day: '2026-11-21',
    best: 25,
    reached: Array.from({ length: of }, (_, i) => i >= short),
  },
];
const month: Month = {
  from: '2026-10-25',
  to: '2026-11-23',
  trainedDays: 21,
  trainedDaysBefore: 21,
  trainedByWeekday: { MON: 4, TUE: 4, WED: 4, THU: 5, FRI: 4, SAT: 0, SUN: 0 },
  trainedOn: ['2026-11-20', '2026-11-21'],
  exercises: [
    {
      ...numbers,
      exercise: 'pushup',
      unit: 'reps',
      limitSet: 19,
      tests: [
        { day: '2026-10-01', amount: 14 },
        { day: '2026-11-20', amount: 19 },
      ],
      days: [
        { day: '2026-11-20', best: 19, reached: [true] },
        { day: '2026-11-21', best: 25, reached: [true, true, true] },
      ],
    },
    {
      ...numbers,
      exercise: 'plank',
      unit: 'seconds',
      total: 900,
      totalBefore: 600,
      best: 85,
      bestBefore: 60,
      limitSet: 85,
      tests: [{ day: '2026-11-21', amount: 85 }],
      days: [{ day: '2026-11-21', best: 85, reached: [true] }],
    },
    { ...numbers, exercise: 'squat', unit: 'reps' },
    {
      ...numbers,
      exercise: 'lunge',
      unit: 'reps',
      totalBefore: 0,
      bestBefore: null,
      limitSet: 10,
      missedGoals: 8,
      days: [
        { day: '2026-11-20', best: 12, reached: [true, false, false, false, false, false] },
        { day: '2026-11-21', best: 10, reached: [false, false, false, true, true, true] },
      ],
    },
    {
      ...numbers,
      exercise: 'situp',
      unit: 'reps',
      sets: 0,
      total: 0,
      best: null,
      bestBefore: 15,
      days: [],
    },
  ],
};
const review: Review = {
  summary: 'As many days as the month before. Weekends are still empty.',
  shape: 'Push-ups and plank reach further than a month ago.',
  stronger: [
    { exercise: 'pushup', text: 'Your best set keeps climbing.', chart: 'best' },
    { exercise: 'plank', text: 'You held far longer in all.', chart: 'total' },
  ],
  same: [{ exercise: 'squat', text: 'Every set reached its goal.', chart: 'none' }],
  weaker: [{ exercise: 'lunge', text: 'They fade after the first set.', chart: 'missed' }],
  focus: 'Stronger legs',
  remember: 'Lunges are hard for them. They never train on weekends.',
};

const problems = (changed: unknown) =>
  reviewOf(month)
    .safeParse(changed)
    .error?.issues.map(({ message }) => message) ?? [];

describe('reviewOf', () => {
  it('accepts a review that covers every exercise once, with charts that have numbers', () => {
    expect(reviewOf(month).parse(review)).toEqual(review);
  });

  it('refuses a review that skips an exercise, repeats one or names one outside the data', () => {
    expect(problems({ ...review, weaker: [] })).toEqual([
      'lunge must be in exactly one group, found in 0',
    ]);
    expect(problems({ ...review, same: [...review.same, review.weaker[0]] })).toEqual([
      'lunge must be in exactly one group, found in 2',
    ]);
    expect(
      problems({
        ...review,
        same: [...review.same, { exercise: 'burpee', text: 'New.', chart: 'none' }],
      }),
    ).toEqual(['burpee is not in the data']);
  });

  it('refuses a chart with nothing to draw', () => {
    expect(
      problems({
        ...review,
        stronger: [review.stronger[0], { ...review.stronger[1], chart: 'best' }],
      }),
    ).toEqual(['a best chart needs 2 days, plank has 1']);
    expect(problems({ ...review, weaker: [{ ...review.weaker[0], chart: 'total' }] })).toEqual([
      'lunge needs a total in both 30 days for a total chart',
    ]);
    expect(problems({ ...review, same: [{ ...review.same[0], chart: 'missed' }] })).toEqual([
      'squat missed no goals, a missed chart has nothing to show',
    ]);
  });
});

describe('chartFor', () => {
  const [pushup, plank, squat, lunge] = month.exercises;

  it('draws missed sets first, when over a quarter of the goals stopped short', () => {
    expect(chartFor(lunge)).toBe('missed');
    expect(chartFor({ ...squat, missedGoals: 1, days: shortOf(1, 4) })).toBe('total');
    expect(chartFor({ ...squat, missedGoals: 2, days: shortOf(2, 4) })).toBe('missed');
  });

  it('counts a daily total as one goal a day, however many tries it took', () => {
    const fiveDays = [true, false, false, false, true].map((reached, i) => ({
      day: `2026-11-1${i}`,
      best: 30,
      reached: [reached],
    }));
    expect(chartFor({ ...squat, sets: 20, missedGoals: 3, days: fiveDays })).toBe('missed');
  });

  it('then the best set of each day, when it moved; then the total against the 30 days before', () => {
    expect(chartFor(pushup)).toBe('best');
    expect(chartFor({ ...pushup, days: squat.days })).toBe('total');
    expect(chartFor(squat)).toBe('total');
    expect(chartFor(plank)).toBe('total');
  });

  it('draws nothing with nothing to compare', () => {
    expect(chartFor({ ...squat, totalBefore: 240 })).toBe('none');
    expect(chartFor({ ...plank, totalBefore: 0 })).toBe('none');
  });
});

describe('reviewOf, the verdict', () => {
  const pushupTests = (first: number, last: number) => ({
    ...month,
    exercises: [
      {
        ...month.exercises[0],
        tests: [
          { day: '2026-10-01', amount: first },
          { day: '2026-11-20', amount: last },
        ],
      },
      ...month.exercises.slice(1),
    ],
  });
  const pushup = review.stronger[0];
  const verdict = (numbers: Month, groups: Partial<Review>) =>
    reviewOf(numbers)
      .safeParse({ ...review, stronger: [review.stronger[1]], ...groups })
      .error?.issues.map(({ message }) => message) ?? [];

  it('follows two test days: a higher last test is stronger, a lower one weaker, an equal one the same', () => {
    expect(verdict(pushupTests(14, 19), { stronger: review.stronger })).toEqual([]);
    expect(verdict(pushupTests(14, 19), { weaker: [...review.weaker, pushup] })).toEqual([
      'the tests of pushup went from 14 to 19, so it belongs in stronger',
    ]);
    expect(verdict(pushupTests(19, 14), { same: [...review.same, pushup] })).toEqual([
      'the tests of pushup went from 19 to 14, so it belongs in weaker',
    ]);
    expect(verdict(pushupTests(19, 14), { weaker: [...review.weaker, pushup] })).toEqual([]);
    expect(verdict(pushupTests(14, 14), { stronger: review.stronger })).toEqual([
      'the tests of pushup went from 14 to 14, so it belongs in same',
    ]);
  });

  it('compares the last test with the latest one before the 30 days, not the first of the 60', () => {
    const tested = (...amounts: number[]) => ({
      ...month.exercises[0],
      tests: ['2026-09-28', '2026-10-20', '2026-11-20'].map((day, i) => ({
        day,
        amount: amounts[i],
      })),
    });
    expect(groupsFor(tested(20, 30, 25), month.from)).toEqual(['weaker']);
    expect(groupsFor(tested(30, 15, 25), month.from)).toEqual(['stronger']);
    const inMonth = {
      ...month.exercises[0],
      tests: [
        { day: '2026-11-01', amount: 20 },
        { day: '2026-11-20', amount: 18 },
      ],
    };
    expect(groupsFor(inMonth, month.from)).toEqual(['weaker']);
  });

  it('leaves two tests of the 30 days before out of this month’s verdict', () => {
    const before = (first: number, last: number) => ({
      ...month,
      exercises: month.exercises.map((numbers) =>
        numbers.exercise === 'pushup'
          ? {
              ...numbers,
              tests: [
                { day: '2026-10-01', amount: first },
                { day: '2026-10-20', amount: last },
              ],
            }
          : numbers,
      ),
    });
    expect(verdict(before(20, 18), { same: [...review.same, pushup] })).toEqual([]);
    expect(verdict(before(20, 18), { weaker: [...review.weaker, pushup] })).toEqual([
      'pushup reached every goal and no test came out lower, so it is not weaker: a smaller goal that was reached only means the plan asked for less',
    ]);
    expect(verdict(before(14, 19), { stronger: review.stronger })).toEqual([
      'pushup is stronger only when a set of the last 30 days went past every set of the 30 days before',
    ]);
  });

  it('without two test days calls stronger only a best set above the best before with few missed goals', () => {
    const squat = { exercise: 'squat', text: 'You did 25.', chart: 'none' } as const;
    const lunge = { ...review.weaker[0], chart: 'none' } as const;
    expect(verdict(month, { stronger: [...review.stronger, squat], same: [] })).toEqual([
      'squat is stronger only when a set of the last 30 days went past every set of the 30 days before',
    ]);
    expect(verdict(month, { stronger: [...review.stronger, lunge], weaker: [] })).toEqual([
      'lunge is stronger only when a set of the last 30 days went past every set of the 30 days before',
    ]);
    const missing = (missedGoals: number) => ({
      ...month,
      exercises: month.exercises.map((numbers) =>
        numbers.exercise === 'plank'
          ? { ...numbers, sets: 40, missedGoals, days: shortOf(missedGoals, 12) }
          : numbers,
      ),
    });
    expect(verdict(missing(3), { stronger: review.stronger })).toEqual([]);
    expect(verdict(missing(4), { stronger: review.stronger })).toEqual([
      'plank missed 4 of its 12 goals, too many to be stronger',
    ]);
    expect(
      verdict(month, {
        stronger: [review.stronger[0]],
        same: [...review.same, review.stronger[1]],
      }),
    ).toEqual([]);
  });
});

describe('reviewOf, weaker only on evidence', () => {
  const squat = { exercise: 'squat', text: 'Your sets were smaller.', chart: 'none' } as const;
  const withSquat = (changes: Partial<Month['exercises'][number]>): Month => ({
    ...month,
    exercises: month.exercises.map((numbers) =>
      numbers.exercise === 'squat' ? { ...numbers, ...changes } : numbers,
    ),
  });
  const weakerSquat = (numbers: Month) =>
    reviewOf(numbers)
      .safeParse({ ...review, same: [], weaker: [...review.weaker, squat] })
      .error?.issues.map(({ message }) => message) ?? [];

  it('refuses weaker for squats that reached every goal, even a smaller goal than before', () => {
    expect(weakerSquat(withSquat({ best: 20, bestBefore: 25 }))).toEqual([
      'squat reached every goal and no test came out lower, so it is not weaker: a smaller goal that was reached only means the plan asked for less',
    ]);
  });

  it('lets squats be weaker after a missed goal, or a test this month below a set before', () => {
    expect(weakerSquat(withSquat({ missedGoals: 1, days: shortOf(1, 3) }))).toEqual([]);
    expect(weakerSquat(withSquat({ tests: [{ day: '2026-11-20', amount: 22 }] }))).toEqual([]);
    expect(weakerSquat(withSquat({ tests: [{ day: '2026-10-20', amount: 22 }] }))).toHaveLength(1);
  });

  it('gives no line to an exercise trained only in the 30 days before', () => {
    expect(
      problems({
        ...review,
        weaker: [...review.weaker, { exercise: 'situp', text: 'You stopped.', chart: 'none' }],
      }),
    ).toEqual(['situp was not trained in the last 30 days, so it gets no line']);
  });
});

describe('readReport', () => {
  const report = { id: 1, writtenOn: '2026-11-23', month, review, next: null };
  const squats = {
    name: 'Squats, a little more',
    days: 14,
    plan: {
      shape: 'rounds',
      rounds: 3,
      steps: [{ exercise: 'squat', amount: 28, growTo: null, test: false }],
    },
    rest: 60,
    why: 'Squats were easy, so a few more.',
  };
  const profile = { goal: 'stronger', daysAWeek: 5, minutes: 20, avoid: ['burpee'] };

  it('reads a look back before the challenges were asked for', () => {
    expect(readReport(report)).toEqual(report);
  });

  it('still opens a review written before the rules got stricter', () => {
    const squat = { exercise: 'squat', text: 'A little less than before.', chart: 'none' } as const;
    const older = { ...review, same: [], weaker: [...review.weaker, squat] };
    expect(reviewOf(month).safeParse(older).success).toBe(false);
    expect(readReport({ ...report, review: older })).toEqual({ ...report, review: older });
  });

  it('drops a review the screen cannot draw: an unknown exercise, or a chart with nothing to show', () => {
    const burpee = { exercise: 'burpee', text: 'New this month.', chart: 'none' } as const;
    expect(readReport({ ...report, review: { ...review, same: [burpee] } })).toBeNull();
    const lunge = { ...review.weaker[0], chart: 'total' } as const;
    expect(readReport({ ...report, review: { ...review, weaker: [lunge] } })).toBeNull();
  });

  it('reads the challenges with the answers they were written for, and drops a report whose challenges cannot be joined', () => {
    const next = { suggestions: [squats], profile };
    expect(readReport({ ...report, next })).toEqual({ ...report, next });
    const tooMany = { ...squats, plan: { ...squats.plan, rounds: 30 } };
    expect(readReport({ ...report, next: { ...next, suggestions: [tooMany] } })).toBeNull();
  });

  it('keeps texts longer than the coach may write now', () => {
    const long = 'A sentence that runs on past every limit the coach is held to today. '
      .repeat(2)
      .trim();
    const next = { suggestions: [{ ...squats, name: long, why: long }], profile };
    const wordy = {
      ...report,
      review: {
        ...review,
        summary: long,
        shape: long,
        focus: long,
        same: [{ ...review.same[0], text: long }],
      },
      next,
    };
    expect(readReport(wordy)).toEqual(wordy);
  });
});
