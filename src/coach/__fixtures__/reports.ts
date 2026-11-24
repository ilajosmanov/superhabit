import type { Report } from '@/coach/report';

type Next = NonNullable<Report['next']>;

const quiet = { best: null, bestBefore: null, missedGoals: 0, tests: [] };

export const FULL_NEXT: Next = {
  profile: { goal: 'stronger', daysAWeek: 4, minutes: 30, avoid: ['burpee'] },
  suggestions: [
    {
      name: 'Push-ups and squats, a little more a day',
      days: 30,
      plan: {
        shape: 'rounds',
        rounds: 3,
        steps: [
          { exercise: 'squat', amount: 25, growTo: 35, test: false },
          { exercise: 'pushup', amount: 12, growTo: null, test: true },
        ],
      },
      rest: 60,
      why: "Squats stayed at 25 all month, with no misses, so they now grow to 35. Push-ups stay at 12 a set, and the last day asks for as many as you can, so next month's review can show how far your test moves.",
    },
    {
      name: 'Plank ladder, up and back down, each day',
      days: 14,
      plan: {
        shape: 'ladder',
        order: 'updown',
        top: 4,
        steps: [{ exercise: 'plank', first: 30, climb: 10 }],
      },
      rest: 30,
      why: 'Your plank got longer every week, so this ladder climbs from 30 seconds to 60, and back down. Each rung is short enough to hold with good form, and the whole ladder adds up to more than your best day.',
    },
    {
      name: 'Lunges first, while your legs feel fresh',
      days: 21,
      plan: {
        shape: 'rounds',
        rounds: 3,
        steps: [
          { exercise: 'lunge', amount: 10, growTo: null, test: false },
          { exercise: 'glute-bridge', amount: 15, growTo: null, test: false },
        ],
      },
      rest: 60,
      why: 'Lunges stopped short most often because they came after squats. Here they come first, in three rounds of 10 a leg with a minute of rest, so they get your fresh legs instead of what is left at the end.',
    },
  ],
};

export const FULL: Report = {
  writtenOn: '2026-11-23',
  month: {
    from: '2026-10-25',
    to: '2026-11-23',
    trainedDays: 14,
    trainedDaysBefore: 9,
    trainedByWeekday: { MON: 3, TUE: 3, WED: 2, THU: 3, FRI: 3, SAT: 0, SUN: 0 },
    exercises: [
      {
        exercise: 'pushup',
        unit: 'reps',
        sets: 30,
        total: 520,
        totalBefore: 380,
        best: 19,
        bestBefore: 14,
        missedGoals: 0,
        tests: [
          { day: '2026-10-28', amount: 14 },
          { day: '2026-11-08', amount: 16 },
          { day: '2026-11-21', amount: 19 },
        ],
      },
      {
        ...quiet,
        exercise: 'plank',
        unit: 'seconds',
        sets: 20,
        total: 1260,
        totalBefore: 840,
        best: 95,
        bestBefore: 60,
      },
      { ...quiet, exercise: 'squat', unit: 'reps', sets: 28, total: 700, totalBefore: 650 },
      {
        ...quiet,
        exercise: 'lunge',
        unit: 'reps',
        sets: 20,
        total: 160,
        totalBefore: 120,
        missedGoals: 8,
      },
      {
        ...quiet,
        exercise: 'wall-sit',
        unit: 'seconds',
        sets: 10,
        total: 420,
        totalBefore: 610,
        missedGoals: 2,
      },
    ],
  },
  review: {
    summary:
      'You trained 14 of the last 30 days, up from 9 the 30 days before. Most of the days you missed were Saturdays and Sundays, and three of the four Mondays after a weekend away were your shortest workouts of the whole month, by a long way, too.',
    stronger: [
      {
        exercise: 'pushup',
        text: 'Your max push-up test went from 14 in a row to 19 in a row, and the last one came on a day you had already done a full workout. That is five more push-ups in a set than a month ago, all of them clean.',
        chart: 'tests',
      },
      {
        exercise: 'plank',
        text: 'You held a plank for 1,260 seconds in all these 30 days, against 840 seconds the 30 days before. The holds also got longer one by one: your longest single plank went from 60 seconds to 95 seconds now.',
        chart: 'total',
      },
    ],
    same: [
      {
        exercise: 'squat',
        text: 'You did 25 squats in every set, and every set reached its goal without a single miss. That is the same as the 30 days before, so 25 is now too easy for you and the number can go up next month, safely.',
        chart: 'none',
      },
    ],
    weaker: [
      {
        exercise: 'lunge',
        text: '8 of your 20 lunge sets stopped short of the goal, most of them in the third round. Your legs were already tired from the squats that came before, so the lunges got the least of you every single time.',
        chart: 'missed',
      },
      {
        exercise: 'wall-sit',
        text: 'Your wall sits added up to 420 seconds, down from 610 the 30 days before. You skipped them on six of the days they were planned, mostly the ones where they came last in the workout, after the lunges.',
        chart: 'total',
      },
    ],
    focus: 'Legs that last to the last set',
    remember:
      'Lunges are hard for you, mostly when they come after squats in the same workout. You never train on Saturdays or Sundays, and Monday after a weekend off is often a short day. Burpees are left out on purpose. Push-up tests went well every time, and you liked seeing the number go up with each test.',
  },
  next: FULL_NEXT,
};

export const MINIMAL_NEXT: Next = {
  profile: { goal: 'habit', daysAWeek: 3, minutes: 10, avoid: [] },
  suggestions: [
    {
      name: 'Squats, three days a week',
      days: 14,
      plan: {
        shape: 'rounds',
        rounds: 1,
        steps: [{ exercise: 'squat', amount: 15, growTo: null, test: false }],
      },
      rest: 0,
      why: 'Three short days a week build the habit.',
    },
  ],
};

export const MINIMAL: Report = {
  writtenOn: '2026-11-23',
  month: {
    from: '2026-10-25',
    to: '2026-11-23',
    trainedDays: 3,
    trainedDaysBefore: 0,
    trainedByWeekday: { MON: 1, TUE: 0, WED: 1, THU: 0, FRI: 0, SAT: 1, SUN: 0 },
    exercises: [{ ...quiet, exercise: 'squat', unit: 'reps', sets: 3, total: 45, totalBefore: 0 }],
  },
  review: {
    summary: 'You trained 3 days, your first in RepRepGo.',
    stronger: [],
    same: [{ exercise: 'squat', text: 'You did 15 squats each time.', chart: 'none' }],
    weaker: [],
    focus: 'A steady week',
    remember: 'Just starting out.',
  },
  next: MINIMAL_NEXT,
};

export const REVIEW_ONLY: Report = { ...FULL, next: null };

export const REPORTS = { full: FULL, minimal: MINIMAL, review: REVIEW_ONLY };
