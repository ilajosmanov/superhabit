import { unitOf } from '@/challenges/builder';
import type { History } from '@/coach/history';
import type { Month } from '@/coach/month';
import type { Report } from '@/coach/report';
import type { ExerciseId } from '@/exercises/registry';

type Next = NonNullable<Report['next']>;
type Numbers = Month['exercises'][number];

const TRAINED = [
  '2026-10-26',
  '2026-10-27',
  '2026-10-28',
  '2026-10-29',
  '2026-10-30',
  '2026-11-03',
  '2026-11-06',
  '2026-11-09',
  '2026-11-11',
  '2026-11-12',
  '2026-11-16',
  '2026-11-17',
  '2026-11-19',
  '2026-11-20',
];

const daysOf = (on: readonly string[], bests: readonly number[], reached: boolean[][] = []) =>
  bests.map((best, i) => ({ day: on[i] ?? '', best, reached: reached[i] ?? [true, true, true] }));

const quiet = { best: null, bestBefore: null, limitSet: null, missedGoals: 0, tests: [], days: [] };

const pushup: Numbers = {
  exercise: 'pushup',
  unit: 'reps',
  sets: 36,
  total: 520,
  totalBefore: 380,
  best: 19,
  bestBefore: 14,
  limitSet: 19,
  missedGoals: 0,
  tests: [
    { day: '2026-10-28', amount: 14 },
    { day: '2026-11-09', amount: 16 },
    { day: '2026-11-20', amount: 19 },
  ],
  days: daysOf(
    TRAINED.filter((day) => day !== '2026-11-03' && day !== '2026-11-12'),
    [12, 13, 14, 13, 14, 15, 16, 15, 16, 17, 18, 19],
  ),
};

const plank: Numbers = {
  ...quiet,
  exercise: 'plank',
  unit: 'seconds',
  sets: 20,
  total: 1260,
  totalBefore: 840,
  best: 95,
  bestBefore: 60,
  days: daysOf(
    TRAINED.filter(
      (day) => !['2026-10-26', '2026-11-06', '2026-11-12', '2026-11-20'].includes(day),
    ),
    [60, 60, 65, 70, 70, 75, 80, 85, 90, 95],
  ),
};

const SHORT = [[], [3, 5], [0, 1, 2, 4, 5, 6]];
const lunge: Numbers = {
  ...quiet,
  exercise: 'lunge',
  unit: 'reps',
  sets: 21,
  total: 160,
  totalBefore: 120,
  best: 10,
  bestBefore: 12,
  limitSet: 9,
  missedGoals: 8,
  days: daysOf(
    [
      '2026-10-27',
      '2026-10-29',
      '2026-11-03',
      '2026-11-09',
      '2026-11-12',
      '2026-11-17',
      '2026-11-19',
    ],
    [10, 10, 10, 9, 10, 9, 10],
    Array.from({ length: 7 }, (_, day) => SHORT.map((short) => !short.includes(day))),
  ),
};

const wallSit: Numbers = {
  ...quiet,
  exercise: 'wall-sit',
  unit: 'seconds',
  sets: 13,
  total: 420,
  totalBefore: 610,
  best: 45,
  bestBefore: 60,
  limitSet: 40,
  missedGoals: 2,
  days: daysOf(
    ['2026-10-28', '2026-11-03', '2026-11-11', '2026-11-12', '2026-11-16', '2026-11-19'],
    [40, 45, 45, 40, 45, 45],
    [
      [true, true, true],
      [true, true, true],
      [true, true, true],
      [true, false, false],
    ],
  ),
};

const squat: Numbers = {
  ...quiet,
  exercise: 'squat',
  unit: 'reps',
  sets: 28,
  total: 700,
  totalBefore: 650,
  best: 25,
  bestBefore: 25,
  days: daysOf(TRAINED.slice(0, 9), [25, 25, 25, 25, 25, 25, 25, 25, 25]),
};

const situp: Numbers = {
  ...quiet,
  exercise: 'situp',
  unit: 'reps',
  sets: 18,
  total: 270,
  totalBefore: 255,
  best: 15,
  bestBefore: 15,
  limitSet: 14,
  missedGoals: 2,
  days: daysOf(
    TRAINED.slice(4, 10),
    [15, 15, 15, 14, 15, 15],
    [
      [true, true, true],
      [true, true, true],
      [true, true, true],
      [true, false, false],
    ],
  ),
};

export const MONTH: Month = {
  from: '2026-10-25',
  to: '2026-11-23',
  trainedDays: 14,
  trainedDaysBefore: 9,
  trainedByWeekday: { MON: 3, TUE: 3, WED: 2, THU: 3, FRI: 3, SAT: 0, SUN: 0 },
  trainedOn: TRAINED,
  exercises: [pushup, plank, situp, squat, lunge, wallSit],
};

export const FULL_NEXT: Next = {
  profile: { goal: 'stronger', daysAWeek: 4, minutes: 30, avoid: ['burpee'] },
  suggestions: [
    {
      name: 'Squats and push-ups',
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
      why: 'Squats grow from 25 to 35. Push-ups hold at 12.',
    },
    {
      name: 'Lunges first',
      days: 21,
      plan: {
        shape: 'rounds',
        rounds: 3,
        steps: [
          { exercise: 'lunge', amount: 10, growTo: null, test: false },
          { exercise: 'situp', amount: 15, growTo: null, test: false },
        ],
      },
      rest: 60,
      why: 'Lunges open the workout, on fresh legs.',
    },
    {
      name: 'Plank ladder',
      days: 14,
      plan: {
        shape: 'ladder',
        order: 'updown',
        top: 4,
        steps: [{ exercise: 'plank', first: 30, climb: 10 }],
      },
      rest: 30,
      why: '30 to 60 seconds and back down, every day.',
    },
  ],
};

export const FOUR_NEXT: Next = {
  profile: FULL_NEXT.profile,
  suggestions: [
    ...FULL_NEXT.suggestions.map((suggestion) => ({ ...suggestion, days: 30 as const })),
    {
      name: 'Wall sit, a little longer',
      days: 30,
      plan: {
        shape: 'rounds',
        rounds: 2,
        steps: [{ exercise: 'wall-sit', amount: 40, growTo: 50, test: false }],
      },
      rest: 45,
      why: 'Wall sits start at 40 seconds, where every set held.',
    },
  ],
};

export const FULL: Report = {
  id: 2,
  writtenOn: '2026-11-23',
  month: MONTH,
  review: {
    summary: 'Five more days than the month before. Weekends are still empty.',
    shape: 'Push-ups and plank reach further than a month ago. Lunges and wall sit pulled back.',
    stronger: [
      {
        exercise: 'pushup',
        text: 'Five more in a row than a month ago, every one clean.',
        chart: 'best',
      },
      { exercise: 'plank', text: 'Longer every week. Ready for something harder.', chart: 'best' },
    ],
    same: [
      { exercise: 'squat', text: 'Every set reached 25. Too easy now.', chart: 'none' },
      { exercise: 'situp', text: 'Steady at 15, two sets short.', chart: 'none' },
    ],
    weaker: [
      { exercise: 'lunge', text: 'They fade in round 3, right after the squats.', chart: 'missed' },
      {
        exercise: 'wall-sit',
        text: 'Skipped on 6 of 13 days, mostly when it came last.',
        chart: 'total',
      },
    ],
    focus: 'Legs that last to the last set',
    remember:
      'Lunges are hard for you, mostly after squats. You never train on weekends. Burpees are left out on purpose.',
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
  id: 3,
  writtenOn: '2026-11-23',
  month: {
    from: '2026-10-25',
    to: '2026-11-23',
    trainedDays: 3,
    trainedDaysBefore: 0,
    trainedByWeekday: { MON: 1, TUE: 0, WED: 1, THU: 0, FRI: 0, SAT: 1, SUN: 0 },
    trainedOn: ['2026-11-14', '2026-11-16', '2026-11-18'],
    exercises: [
      {
        ...quiet,
        exercise: 'squat',
        unit: 'reps',
        sets: 3,
        total: 45,
        totalBefore: 0,
        best: 15,
        days: daysOf(
          ['2026-11-14', '2026-11-16', '2026-11-18'],
          [15, 15, 15],
          [[true], [true], [true]],
        ),
      },
    ],
  },
  review: {
    summary: 'Three days, your first in RepRepGo.',
    shape: 'One exercise so far, so there is no shape yet.',
    stronger: [],
    same: [{ exercise: 'squat', text: 'You did 15 squats each time.', chart: 'none' }],
    weaker: [],
    focus: 'A steady week',
    remember: 'Just starting out.',
  },
  next: MINIMAL_NEXT,
};

export const REVIEW_ONLY: Report = { ...FULL, next: null };

export const FOUR: Report = { ...FULL, next: FOUR_NEXT };

export const REPORTS = { full: FULL, minimal: MINIMAL, review: REVIEW_ONLY };

const monthOf = (
  month: string,
  trainedDays: number,
  bests: readonly (readonly [ExerciseId, number])[],
): History['months'][number] => ({
  month,
  trainedDays,
  workouts: trainedDays + 1,
  reps: trainedDays * 70,
  heldSeconds: trainedDays * 95,
  exercises: bests.map(([exercise, best]) => ({ exercise, unit: unitOf(exercise), best })),
});

export const HISTORY: History = {
  months: [
    monthOf('2025-12', 4, [
      ['pushup', 6],
      ['squat', 12],
    ]),
    monthOf('2026-01', 0, []),
    monthOf('2026-03', 6, [
      ['pushup', 7],
      ['squat', 14],
      ['situp', 8],
    ]),
    monthOf('2026-04', 5, [
      ['pushup', 8],
      ['squat', 14],
      ['situp', 9],
    ]),
    monthOf('2026-05', 7, [
      ['pushup', 8],
      ['plank', 25],
      ['squat', 15],
      ['situp', 10],
    ]),
    monthOf('2026-06', 8, [
      ['pushup', 8],
      ['plank', 30],
      ['situp', 10],
      ['squat', 15],
    ]),
    monthOf('2026-07', 12, [
      ['pushup', 10],
      ['plank', 40],
      ['situp', 12],
      ['squat', 18],
    ]),
    monthOf('2026-08', 16, [
      ['pushup', 12],
      ['plank', 50],
      ['situp', 14],
      ['squat', 20],
      ['lunge', 8],
    ]),
    monthOf('2026-09', 15, [
      ['pushup', 13],
      ['plank', 55],
      ['situp', 15],
      ['squat', 25],
      ['lunge', 10],
      ['wall-sit', 40],
    ]),
    monthOf('2026-10', 9, [
      ['pushup', 14],
      ['plank', 60],
      ['situp', 15],
      ['squat', 25],
      ['lunge', 12],
      ['wall-sit', 60],
    ]),
    monthOf('2026-11', 14, [
      ['pushup', 19],
      ['plank', 95],
      ['situp', 15],
      ['squat', 25],
      ['lunge', 10],
      ['wall-sit', 45],
    ]),
  ],
  reviews: [
    { id: 'r-sep', writtenOn: '2026-09-25', trainedDays: 15, focus: 'Longer holds' },
    { id: 'r-oct', writtenOn: '2026-10-24', trainedDays: 9, focus: 'Back to three days a week' },
    {
      id: 'r-nov',
      writtenOn: '2026-11-23',
      trainedDays: 14,
      focus: 'Legs that last to the last set',
    },
  ],
};

export const NEW_HISTORY: History = {
  months: [
    monthOf('2026-11', 4, [
      ['squat', 15],
      ['pushup', 8],
    ]),
  ],
  reviews: [],
};
