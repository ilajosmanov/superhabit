import { expect } from 'vite-plus/test';

import { digest, type Training } from '../digest';
import type { NextRequest } from '../prompt';
import { tooLittle, tooMuch } from '../rules';
import { daysFrom, each } from './ran';
import { TODAY, TWO_MONTHS } from './two-months';
import { unitOf } from '@/challenges/builder';
import type { Suggestion } from '@/coach/challenge';
import type { Review } from '@/coach/review';
import type { ExerciseId } from '@/exercises/registry';

export type Planned = Pick<NextRequest, 'month' | 'profile'>;
export const request: Planned = {
  month: digest(TWO_MONTHS, TODAY),
  profile: { goal: 'stronger', daysAWeek: 5, minutes: 20, avoid: [] },
};

export const line = (exercise: ExerciseId, text: string): Review['same'][number] => ({
  exercise,
  text,
  chart: 'none',
});
export const rounds = (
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
export const review: Review = {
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
export const lighter = rounds('Lunges, lighter', 3, [{ exercise: 'lunge', amount: 10 }]);
export const suggesting = (...suggestions: Suggestion[]) => tooMuch(request, { suggestions });
export const little = (...suggestions: Suggestion[]) => tooLittle(request, { suggestions });
export const MAIN_DROPPED =
  'no challenge carries "Basics, more push-ups" forward: one challenge of at least 3 rounds with squat at least 25 in one set and 60 in a day and pushup at least 12 in one set and 29 in a day, ending with a test';
export const kept = (exercise: ExerciseId, days: number) =>
  `the plan has no ${exercise}, which they trained on ${days} days: keep it in a challenge`;
export const thin = (seconds: number, least = 600, minutes = 20, offersNew = true) =>
  expect.stringMatching(
    new RegExp(
      `^all the challenges together take about ${seconds} seconds on their longest day, counting each rest as at most 90 seconds, under the ${least} of "workoutSeconds": bring the day near their ${minutes} minutes with (?${offersNew ? '=' : '!'}.*one new exercise at an easy start)`,
    ),
  );

export const ofMonth = (training: Training): Planned => ({
  month: digest(training, TODAY),
  profile: { goal: 'stronger', daysAWeek: 5, minutes: 20, avoid: [] },
});
export const logged = (
  exercise: ExerciseId,
  n: number,
  goal: object = { type: unitOf(exercise), n },
) =>
  unitOf(exercise) === 'seconds'
    ? { exercise, goal, heldMs: n * 1000 }
    : { exercise, goal, reps: n };
export const trainedFor = (exercise: ExerciseId, n: number, count: number) => ({
  plan: [{ steps: [{ exercise, goal: { type: unitOf(exercise), n } }], rounds: count }],
  on: each(
    daysFrom('2026-11-01', 10),
    Array.from({ length: count }, () => logged(exercise, n)),
  ),
});
export const testOf = (exercise: ExerciseId, n: number) => ({
  plan: [{ steps: [{ exercise, goal: { type: 'max' } }], rounds: 1 }],
  on: { '2026-11-20': [logged(exercise, n, { type: 'max' })] },
});
