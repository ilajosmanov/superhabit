import { amountsOf, sessionsOf } from '../src/coach/amounts';
import { byWorkouts, mostlyHard } from '../src/coach/ceilings';
import type { Digest } from '../src/coach/digest';
import { lookedBack, told, type NextRequest } from '../src/coach/prompt';
import { mainTraining, NORMAL_REST, workoutLimits } from '../src/coach/rules';
import { nextTexts, reviewTexts, shownTexts } from '../src/coach/texts';
import { challengeOf, suggestionSchema } from '@/coach/challenge';
import { WINDOW } from '@/coach/month';
import { onTheirDays, type Next } from '@/coach/next';
import type { Review } from '@/coach/review';
import type { ExerciseId } from '@/exercises/registry';
import { expand, readChallengePlan, sessionOn } from '@/workout/plan/plan';

const MONTH_NAMES =
  'Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|June?|July?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?';
const DATES = new RegExp(
  `\\b(?:\\d{1,2}(?:st|nd|rd|th)?(?: of)? (?:${MONTH_NAMES})|(?:${MONTH_NAMES})\\.? \\d{1,2}(?:st|nd|rd|th)?|\\d{4}-\\d{2}-\\d{2}|\\d{1,2}/\\d{1,2}(?:/\\d{2,4})?|(?:19|20)\\d{2}|\\d{1,2}(?:st|nd|rd|th))\\b`,
  'g',
);
const CLOCK = /\b(\d+):([0-5]\d)\b/g;

const numbersIn = (text: string) =>
  (
    text
      .replace(DATES, ' ')
      .replace(CLOCK, (_, minutes: string, seconds: string) =>
        String(Number(minutes) * 60 + Number(seconds)),
      )
      .replace(/(\d),(?=\d{3})/g, '$1')
      .match(/\d+(?:\.\d+)?/g) ?? []
  ).map(Number);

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
    ...numbersOf(told({ ...request, review: lookedBack(review) }), ['lastRepsSlower', 'review']),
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

const QUIT = /\b(quit|quitting|gave up|giving up|abandon\w*|you left|dropped out)\b/i;

export const quitInvented = ({ month }: Case, review: Review, next: Next): string[] =>
  month.challenges.some(({ leftOn }) => leftOn !== null)
    ? []
    : [...reviewTexts(review), ...nextTexts(next)]
        .filter((text) => QUIT.test(text))
        .map((text) => `a quit nobody made in "${text}"`);

const HALF = 0.5;

const DROPPED_DAYS = 3;

const LETS_GO: Digest['challenges'][number]['leftBecause'][] = ['hurt', 'too_hard'];

const letGo = (month: Digest, exercise: ExerciseId) =>
  month.challenges.some(
    (challenge) =>
      challenge.leftOn !== null &&
      LETS_GO.includes(challenge.leftBecause) &&
      (exercise in challenge.asked ||
        (readChallengePlan(challenge.plan, challenge.days, challenge.dailyTotal)?.parts ?? []).some(
          ({ steps }) => steps.some((step) => step.exercise === exercise),
        )),
  );

export function exerciseDropped({ month, profile }: Case, next: Next): string[] {
  const planned = new Set(
    next.suggestions.flatMap(({ plan }) => plan.steps.map(({ exercise }) => exercise)),
  );
  return month.exercises.flatMap(({ exercise, days }) =>
    days.length < DROPPED_DAYS ||
    planned.has(exercise) ||
    profile.avoid.some((avoided) => avoided === exercise) ||
    letGo(month, exercise)
      ? []
      : [`${exercise}, trained on ${days.length} days, is in no suggestion`],
  );
}

const SECONDS_A_REP = 3;

function longestDay({ month, profile }: Case, next: Next) {
  const challenges = valid(next).map((suggestion) => {
    const challenge = onTheirDays(month, profile)(suggestion);
    return Array.from({ length: challenge.days }, (_, i) => i + 1)
      .filter((day) => challenge.schedule?.[day - 1] !== 'rest')
      .map((day) =>
        expand(sessionOn(challenge, day)).reduce((seconds, { exercise, goal }) => {
          if (goal.type === 'max') return seconds;
          if (exercise === 'rest') return seconds + Math.min(goal.n, NORMAL_REST);
          return seconds + (goal.type === 'reps' ? SECONDS_A_REP : 1) * goal.n;
        }, 0),
      );
  });
  const days = Math.max(0, ...challenges.map(({ length }) => length));
  return Math.max(
    0,
    ...Array.from({ length: days }, (_, day) =>
      challenges.reduce((sum, seconds) => sum + (seconds[day] ?? 0), 0),
    ),
  );
}

export function timeUnused(request: Case, next: Next): string[] {
  const { profile } = request;
  const { least } = workoutLimits(request);
  const half = profile.minutes * 60 * HALF;
  if (profile.goal === 'habit' || least === null) return [];
  if (least > half) return [`the least of ${least} s is over half their ${profile.minutes * 60} s`];
  const seconds = longestDay(request, next);
  return seconds < least
    ? [
        `the suggestions take ${seconds} s, under the least of ${least} s, each rest counted up to ${NORMAL_REST} s`,
      ]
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

export function mainTrainingDropped(request: Case, next: Next): string[] {
  const { month, profile } = request;
  const main = byWorkouts(month).at(-1);
  if (!main || main.leftOn !== null || mostlyHard(main)) return [];
  const told = mainTraining(request);
  const core = coreOf(main).filter(
    (exercise) =>
      month.exercises.some((trained) => trained.exercise === exercise) &&
      !profile.avoid.some((avoid) => avoid === exercise) &&
      !letGo(month, exercise),
  );
  const carries = valid(next).some((suggestion) => {
    const { plan } = suggestion;
    const amounts = amountsOf(sessionsOf(onTheirDays(month, profile)(suggestion)));
    const tested = plan.shape === 'rounds' && plan.steps.some(({ test }) => test);
    const rounds =
      plan.shape === 'rounds' ? plan.rounds : plan.order === 'updown' ? plan.top * 2 - 1 : plan.top;
    return (
      core.every((exercise) => amounts.has(exercise)) &&
      rounds >= (told?.rounds ?? 1) &&
      [...amounts].every(([exercise, now]) => {
        const was = main.asked[exercise];
        return (
          was === undefined ||
          !told?.least[exercise] ||
          ((was.set === null || now.set >= was.set * SMALL_STEP_DOWN) &&
            now.day >= was.day * SMALL_STEP_DOWN)
        );
      }) &&
      (profile.goal !== 'stronger' || tested)
    );
  });
  return carries ? [] : [`no suggestion carries "${main.name}" forward`];
}
