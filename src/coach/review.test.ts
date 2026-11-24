import { describe, expect, it } from 'vite-plus/test';

import type { Month } from './month';
import { readReport } from './report';
import { reviewOf, type Review } from './review';

const numbers = {
  sets: 12,
  total: 240,
  totalBefore: 200,
  best: 25,
  bestBefore: 25,
  missedGoals: 0,
  tests: [],
};
const month: Month = {
  from: '2026-10-25',
  to: '2026-11-23',
  trainedDays: 21,
  trainedDaysBefore: 21,
  trainedByWeekday: { MON: 4, TUE: 4, WED: 4, THU: 5, FRI: 4, SAT: 0, SUN: 0 },
  exercises: [
    {
      ...numbers,
      exercise: 'pushup',
      unit: 'reps',
      tests: [
        { day: '2026-10-01', amount: 14 },
        { day: '2026-11-20', amount: 19 },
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
      tests: [{ day: '2026-11-21', amount: 85 }],
    },
    { ...numbers, exercise: 'squat', unit: 'reps' },
    {
      ...numbers,
      exercise: 'lunge',
      unit: 'reps',
      totalBefore: 0,
      bestBefore: null,
      missedGoals: 8,
    },
  ],
};
const review: Review = {
  summary: 'You trained 21 days, the same as the 30 days before. You never trained on a weekend.',
  stronger: [
    { exercise: 'pushup', text: 'You went from 14 in a row to 19.', chart: 'tests' },
    { exercise: 'plank', text: 'You held 900 seconds in all, up from 600.', chart: 'total' },
  ],
  same: [{ exercise: 'squat', text: 'You did 25 every set.', chart: 'none' }],
  weaker: [{ exercise: 'lunge', text: '8 of your 12 sets stopped short.', chart: 'missed' }],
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
        stronger: [review.stronger[0], { ...review.stronger[1], chart: 'tests' }],
      }),
    ).toEqual(['a tests chart needs 2 test days, plank has 1']);
    expect(problems({ ...review, weaker: [{ ...review.weaker[0], chart: 'total' }] })).toEqual([
      'lunge needs a total in both 30 days for a total chart',
    ]);
    expect(problems({ ...review, same: [{ ...review.same[0], chart: 'missed' }] })).toEqual([
      'squat missed no goals, a missed chart has nothing to show',
    ]);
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

  it('without two test days calls stronger only a best set above the best before with few missed goals', () => {
    const squat = { exercise: 'squat', text: 'You did 25.', chart: 'none' } as const;
    const lunge = { ...review.weaker[0], chart: 'none' } as const;
    expect(verdict(month, { stronger: [...review.stronger, squat], same: [] })).toEqual([
      'squat is stronger only with a best set above its best before',
    ]);
    expect(verdict(month, { stronger: [...review.stronger, lunge], weaker: [] })).toEqual([
      'lunge is stronger only with a best set above its best before',
    ]);
    const missing = (missedGoals: number) => ({
      ...month,
      exercises: month.exercises.map((numbers) =>
        numbers.exercise === 'plank' ? { ...numbers, missedGoals } : numbers,
      ),
    });
    expect(verdict(missing(3), { stronger: review.stronger })).toEqual([]);
    expect(verdict(missing(4), { stronger: review.stronger })).toEqual([
      'plank missed 4 of its 12 goals, too many to be stronger',
    ]);
    expect(
      verdict(month, {
        stronger: [review.stronger[0]],
        weaker: [...review.weaker, review.stronger[1]],
      }),
    ).toEqual([]);
  });
});

describe('readReport', () => {
  const report = { writtenOn: '2026-11-23', month, review, next: null };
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
    expect(readReport({ ...report, review: { ...review, weaker: [] } })).toBeNull();
  });

  it('reads the challenges with the answers they were written for, and drops a report whose challenges break them', () => {
    const next = { suggestions: [squats], profile };
    expect(readReport({ ...report, next })).toEqual({ ...report, next });
    expect(
      readReport({ ...report, next: { ...next, profile: { ...profile, avoid: ['squat'] } } }),
    ).toBeNull();
  });
});
