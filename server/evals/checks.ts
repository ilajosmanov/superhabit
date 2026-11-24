import type { Digest } from '../src/coach/digest';
import type { NextRequest } from '../src/coach/prompt';
import { amountsOf, sessionsOf } from '../src/coach/amounts';
import { byWorkouts, mostlyHard, nextTexts, reviewTexts, trainedMost } from '../src/coach/rules';
import { challengeOf, suggestionSchema, type Suggestion } from '@/coach/challenge';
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

function shapesOf(month: Digest) {
  const shapes = new Map<ExerciseId, number | 'ladder'>();
  for (const { plan, days, dailyTotal } of byWorkouts(month))
    for (const part of readChallengePlan(plan, days, dailyTotal)?.parts ?? [])
      for (const { exercise, goal } of part.steps)
        if (exercise !== 'rest' && goal.type !== 'max')
          shapes.set(exercise, part.ladder ? 'ladder' : part.rounds);
  return shapes;
}

function changesOf(month: Digest, { plan }: Suggestion): string[] {
  const most = trainedMost(month);
  const shapes = shapesOf(month);
  const added = plan.steps
    .filter(({ exercise }) => !most.has(exercise))
    .map(({ exercise }) => `adds ${exercise}`);
  const before = plan.steps.flatMap(({ exercise }) => {
    const shape = shapes.get(exercise);
    return shape === undefined ? [] : [shape];
  });
  if (plan.shape === 'ladder')
    return [...(before.every((shape) => shape === 'ladder') ? [] : ['the shape']), ...added];
  return [
    ...(before.some((shape) => shape !== plan.rounds) ? ['the rounds'] : []),
    ...added,
    ...plan.steps
      .filter(({ exercise, amount, growTo }) => {
        const was = most.get(exercise)?.asked[exercise];
        return was !== undefined && (amount !== was.set || growTo !== null);
      })
      .map(({ exercise }) => `changes ${exercise}`),
  ];
}

export const moreThanOneChange = (month: Digest, next: Next): string[] =>
  valid(next).flatMap((suggestion) => {
    const changes = changesOf(month, suggestion);
    return changes.length > 1 ? [`"${suggestion.name}" ${changes.join(' and ')}`] : [];
  });

const SMALL_STEP_DOWN = 0.8;

const coreOf = ({ plan, days, dailyTotal }: Digest['challenges'][number]) =>
  (readChallengePlan(plan, days, dailyTotal)?.parts ?? [])
    .map(({ steps }) =>
      steps.flatMap(({ exercise, goal }) =>
        exercise === 'rest' || goal.type === 'max' ? [] : [exercise],
      ),
    )
    .reduce<string[]>((most, exercises) => (exercises.length > most.length ? exercises : most), []);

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
          (now.set >= was.set * SMALL_STEP_DOWN && now.day >= was.day * SMALL_STEP_DOWN)
        );
      }) &&
      (profile.goal !== 'stronger' || tested)
    );
  });
  return carries ? [] : [`no suggestion carries "${main.name}" forward`];
}
