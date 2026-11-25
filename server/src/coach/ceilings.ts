import type { Digest } from './digest';
import { RANGE, unitOf } from '@/challenges/builder';
import type { Profile } from '@/coach/profile';
import { isExerciseId, type ExerciseId } from '@/exercises/registry';

export const EASY_SET = 3;
export const EASY_SETS = 3;

export type Challenged = Digest['challenges'][number];
export type Planned = { month: Digest; profile: Profile; review?: { weaker: ExerciseId[] } };
export type Kind = 'set' | 'day';
export type Cap = { n: number; why: string };
export type Bound = { exercise: ExerciseId; set: Cap | null; day: Cap | null };

export const mostlyHard = ({ felt }: Challenged) => felt.hard > felt.easy + felt.okay;

export const byWorkouts = (month: Digest) =>
  [...month.challenges].sort(
    (a, b) => a.workouts - b.workouts || a.startedOn.localeCompare(b.startedOn),
  );

const askedIn = (challenge: Challenged) =>
  Object.entries(challenge.asked).flatMap(([exercise, was]) =>
    isExerciseId(exercise) && was ? [[exercise, was] as const] : [],
  );

const higher = <T extends Cap | null>(a: T, b: Cap | null): T | Cap =>
  a === null || (b !== null && b.n > a.n) ? (b ?? a) : a;

const atLeastOneSet = (exercise: ExerciseId, cap: Cap | null): Cap | null =>
  cap && { ...cap, n: Math.max(cap.n, RANGE[unitOf(exercise)].min) };

const fifthAbove = (n: number) => Math.floor((n * 6) / 5);

export const numbersOf = ({ month }: Planned, exercise: ExerciseId) =>
  month.exercises.find((other) => other.exercise === exercise);

export const latestTest = (request: Planned, exercise: ExerciseId) =>
  numbersOf(request, exercise)
    ?.tests.filter(({ day }) => day >= request.month.from)
    .at(-1)?.amount;

function ceilings(request: Planned, exercise: ExerciseId): Record<Kind, Cap> {
  const numbers = numbersOf(request, exercise);
  const was = numbers?.asked ?? null;
  const tried = numbers?.goalSet ?? null;
  const test = latestTest(request, exercise);
  const lifted =
    test === undefined
      ? null
      : {
          n: Math.ceil((test * 2) / 3),
          why: `two thirds of their latest test of ${test}, rounded up`,
        };
  const stepped =
    was !== null && was.set !== null
      ? { n: fifthAbove(was.set), why: `a fifth above the ${was.set} asked of them in one set` }
      : tried === null
        ? null
        : { n: fifthAbove(tried), why: `a fifth above the ${tried} they did in one set` };
  const set = higher(stepped, lifted) ?? {
    n: EASY_SET * RANGE[unitOf(exercise)].min,
    why: 'an easy start for an exercise with nothing to measure it by',
  };
  if (was === null)
    return {
      set,
      day: {
        n: EASY_SETS * Math.max(set.n, RANGE[unitOf(exercise)].min),
        why: `${EASY_SETS} sets as big as one set may be`,
      },
    };
  const day = {
    n: fifthAbove(was.day),
    why: `a fifth above the ${was.day} asked of them in a day`,
  };
  if (set !== lifted) return { set, day };
  if (was.set === null)
    return { set, day: higher(day, { n: set.n, why: `one set of ${set.why}` }) };
  return {
    set,
    day: {
      n: Math.floor((was.day * set.n) / was.set),
      why: `the ${was.day} asked of them in a day raised as much as one set may after their test of ${test}`,
    },
  };
}

export function bounds(request: Planned, exercises: ExerciseId[]): Bound[] {
  const against = (
    challenges: Challenged[],
    capOf: (challenge: Challenged, exercise: ExerciseId, was: number, kind: Kind) => Cap,
  ) =>
    challenges.flatMap((challenge) =>
      askedIn(challenge)
        .filter(([exercise]) => exercises.includes(exercise))
        .map(([exercise, was]) => {
          const cap = (kind: Kind) => {
            const n = was[kind];
            return n === null ? null : capOf(challenge, exercise, n, kind);
          };
          return { exercise, set: cap('set'), day: cap('day') };
        }),
    );
  const stayed = (exercise: ExerciseId, kind: Kind) =>
    request.month.challenges
      .filter(({ leftOn }) => leftOn === null)
      .reduce<Cap | null>((most, { name, asked }) => {
        const n = asked[exercise]?.[kind] ?? null;
        return n === null
          ? most
          : higher(most, { n, why: `what "${name}" asked of them, which they did not leave` });
      }, null);
  return [
    ...exercises.map((exercise) => ({ exercise, ...ceilings(request, exercise) })),
    ...against(
      request.month.challenges.filter(({ leftBecause }) => leftBecause === 'too_hard'),
      (challenge, exercise, was, kind) =>
        higher(
          { n: was - 1, why: `they left "${challenge.name}" as too hard at ${was}` },
          stayed(exercise, kind),
        ),
    ),
    ...against(request.month.challenges.filter(mostlyHard), (challenge, _, was) => ({
      n: was,
      why: `what "${challenge.name}" asked, which felt mostly hard`,
    })),
  ].map(({ exercise, set, day }) => ({
    exercise,
    set: atLeastOneSet(exercise, set),
    day: atLeastOneSet(exercise, day),
  }));
}

export function mostOf(request: Planned, exercise: ExerciseId): Record<Kind, Cap> {
  const caps = bounds(request, [exercise]);
  const lowest = (kind: Kind) =>
    caps.flatMap((bound) => bound[kind] ?? []).reduce((low, cap) => (cap.n < low.n ? cap : low));
  return { set: lowest('set'), day: lowest('day') };
}
