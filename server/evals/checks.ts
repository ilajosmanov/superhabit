import type { Digest } from '../src/coach/digest';
import type { NextRequest } from '../src/coach/prompt';
import { amountsOf, sessionsOf } from '../src/coach/amounts';
import {
  byWorkouts,
  mostlyHard,
  nextTexts,
  reviewTexts,
  shownTexts,
  workoutSeconds,
} from '../src/coach/rules';
import { challengeOf, suggestionSchema } from '@/coach/challenge';
import { WINDOW } from '@/coach/month';
import type { Next } from '@/coach/next';
import type { Review } from '@/coach/review';
import type { ExerciseId } from '@/exercises/registry';
import { readChallengePlan } from '@/workout/plan/plan';

const numbersIn = (text: string) =>
  (text.replace(/(\d),(?=\d{3})/g, '$1').match(/\d+(?:\.\d+)?/g) ?? []).map(Number);

function numbersOf(value: unknown, skip: string[] = []): number[] {
  if (typeof value === 'number') return [value];
  if (Array.isArray(value)) return value.flatMap((item) => numbersOf(item, skip));
  if (typeof value !== 'object' || value === null) return [];
  return Object.entries(value).flatMap(([key, item]) =>
    skip.includes(key) ? [] : numbersOf(item, skip),
  );
}

export type Case = Omit<NextRequest, 'review'>;

const valid = (next: Next) =>
  next.suggestions.filter((suggestion) => suggestionSchema.safeParse(suggestion).success);

const amountsNumbers = (amounts: ReturnType<typeof amountsOf>) =>
  [...amounts.values()].flatMap(({ set, day }) => [set, day]);

export function inventedNumbers(request: Case, review: Review, next: Next): string[] {
  const known = new Set([
    WINDOW,
    ...numbersOf(request, ['lastRepsSlower']),
    ...valid(next).flatMap((suggestion) => [
      ...numbersOf(suggestion),
      ...amountsNumbers(amountsOf(sessionsOf(challengeOf(suggestion)))),
    ]),
  ]);
  return [...reviewTexts(review), ...nextTexts(next)].flatMap((text) =>
    numbersIn(text)
      .filter((n) => !known.has(n))
      .map((n) => `${n} in "${text}"`),
  );
}

export const recitedNumbers = (review: Review): string[] =>
  shownTexts(review)
    .filter((text) => numbersIn(text).length > 1)
    .map((text) => `more than one number in "${text}"`);

const HALF = 0.5;

const DROPPED_DAYS = 3;

export function exerciseDropped({ month, profile }: Case, next: Next): string[] {
  const planned = new Set(
    next.suggestions.flatMap(({ plan }) => plan.steps.map(({ exercise }) => exercise)),
  );
  const left = month.challenges.filter(({ leftOn }) => leftOn !== null);
  return month.exercises.flatMap(({ exercise, days }) =>
    days.length < DROPPED_DAYS ||
    planned.has(exercise) ||
    profile.avoid.some((avoided) => avoided === exercise) ||
    left.some(({ asked }) => exercise in asked)
      ? []
      : [`${exercise}, trained on ${days.length} days, is in no suggestion`],
  );
}

export function timeUnused(request: Case, next: Next): string[] {
  const { profile } = request;
  if (profile.goal === 'habit') return [];
  const seconds = workoutSeconds(request, next);
  return seconds < profile.minutes * 60 * HALF
    ? [`the suggestions take ${seconds} s of ${profile.minutes * 60} s`]
    : [];
}

const SMALL_STEP_DOWN = 0.8;

const coreOf = ({ plan, days, dailyTotal }: Digest['challenges'][number]) =>
  (readChallengePlan(plan, days, dailyTotal)?.parts ?? [])
    .map(({ steps }) =>
      steps.flatMap(({ exercise, goal }) =>
        exercise === 'rest' || goal.type === 'max' ? [] : [exercise],
      ),
    )
    .reduce<ExerciseId[]>(
      (most, exercises) => (exercises.length > most.length ? exercises : most),
      [],
    );

export function mainTrainingDropped({ month, profile }: Case, next: Next): string[] {
  const main = byWorkouts(month).at(-1);
  if (!main || main.leftOn !== null || mostlyHard(main)) return [];
  const core = coreOf(main).filter(
    (exercise) => !profile.avoid.some((avoid) => avoid === exercise),
  );
  const carries = valid(next).some((suggestion) => {
    const amounts = amountsOf(sessionsOf(challengeOf(suggestion)));
    const tested =
      suggestion.plan.shape === 'rounds' && suggestion.plan.steps.some(({ test }) => test);
    return (
      core.every((exercise) => amounts.has(exercise)) &&
      [...amounts].every(([exercise, now]) => {
        const was = main.asked[exercise];
        return (
          was === undefined ||
          ((was.set === null || now.set >= was.set * SMALL_STEP_DOWN) &&
            now.day >= was.day * SMALL_STEP_DOWN)
        );
      }) &&
      (profile.goal !== 'stronger' || tested)
    );
  });
  return carries ? [] : [`no suggestion carries "${main.name}" forward`];
}
