import { z } from 'zod';

import { COUNTER_VERSIONS, EXERCISES, type Counters, type ExerciseId } from '@/exercises/registry';
import type { LoggedSet } from './logged-set';
import type { FlatSteps, Goal } from './plan';

const attemptSchema = z
  .object({
    startMs: z.number(),
    bottomMs: z.number().nullable(),
    endMs: z.number(),
    counted: z.boolean(),
    depth: z.number().nullable(),
    cue: z.string().nullable(),
  })
  .refine(
    ({ startMs, bottomMs, endMs }) =>
      startMs <= endMs && (bottomMs === null || (startMs <= bottomMs && bottomMs <= endMs)),
  );
export type Attempt = z.infer<typeof attemptSchema>;

// shortcut: a set's attempts aren't capped; one with thousands draws a bar and row each. Cap if one turns up.
export const readAttempts = (json: unknown): Attempt[] =>
  z.array(attemptSchema).safeParse(json).data ?? [];

export type StepResult = {
  id: string;
  workoutId: string;
  planStep: number;
  counterVersion: string;
  exercise: ExerciseId;
  round: number;
  startedAt: number;
  endedAt: number;
  goal: Goal;
  reps: number;
  noReps: number;
  heldMs: number;
  attempts: readonly Attempt[];
  takes: readonly string[];
  // shortcut: stats is a formatted string; keep the numbers when results persist.
  stats: string | null;
};

export const trainedSet = ({ reps, heldMs }: Pick<LoggedSet, 'reps' | 'heldMs'>) =>
  reps > 0 || heldMs > 0;

export function countedWorkouts<T extends { id: string; status: string }>(
  workouts: readonly T[],
  sets: ReadonlyMap<string, readonly Pick<LoggedSet, 'reps' | 'heldMs'>[]>,
): T[] {
  return workouts.filter(
    (workout) => workout.status === 'done' && sets.get(workout.id)?.some(trainedSet),
  );
}

export function statsOf<K extends ExerciseId>(c: Counters, id: K) {
  const metrics = EXERCISES[id].stats(c[id]);
  const cues = c[id].lastRep?.cues ?? [];
  return metrics && (cues.length ? `${metrics} · ${cues.join(', ')}` : metrics);
}

export function finishSet(
  c: Counters,
  set: Pick<
    StepResult,
    | 'id'
    | 'workoutId'
    | 'planStep'
    | 'exercise'
    | 'round'
    | 'startedAt'
    | 'goal'
    | 'attempts'
    | 'takes'
  >,
): StepResult {
  const { exercise } = set;
  const { reps, noReps, heldMs } = c[exercise];
  return {
    ...set,
    counterVersion: COUNTER_VERSIONS[exercise],
    endedAt: Date.now(),
    reps,
    noReps,
    heldMs,
    stats: statsOf(c, exercise),
  };
}

type SetAmount = Pick<StepResult, 'exercise' | 'reps' | 'heldMs'>;

export const setShare = (goal: Goal, amount: number) =>
  goal.type === 'max' ? (amount > 0 ? 1 : 0) : Math.min(1, amount / goal.n);

export function setAmounts(steps: FlatSteps, results: readonly SetAmount[]) {
  return steps
    .filter((step) => step.exercise !== 'rest')
    .map((_, i) => {
      const set = results.at(i);
      if (!set) return 0;
      return EXERCISES[set.exercise].kind === 'hold' ? set.heldMs / 1000 : set.reps;
    });
}

export function shareDone(steps: FlatSteps, results: readonly (SetAmount & { goal: Goal })[]) {
  const sets = steps.filter((step) => step.exercise !== 'rest');
  const amounts = setAmounts(steps, results);
  return (
    sets.reduce((sum, _, i) => sum + (results[i] ? setShare(results[i].goal, amounts[i]) : 0), 0) /
    sets.length
  );
}

export function workoutResults(steps: FlatSteps, sets: readonly LoggedSet[]) {
  const byStep = new Map<number, LoggedSet>();
  for (const set of sets) {
    if (steps[set.planStep]?.exercise === set.exercise && !byStep.has(set.planStep))
      byStep.set(set.planStep, set);
  }
  return steps.flatMap((step, planStep) => {
    if (step.exercise === 'rest') return [];
    const set = byStep.get(planStep);
    return [
      {
        exercise: step.exercise,
        goal: set?.goal ?? step.goal,
        reps: set?.reps ?? 0,
        heldMs: set?.heldMs ?? 0,
      },
    ];
  });
}
