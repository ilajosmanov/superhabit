import { firstTrainingDay } from '@/workout/plan/schedule';
import { isHold } from './hold';
import { rungs } from '@/workout/plan/resolve';
import { EXERCISES, type ExerciseId, type Placement } from '@/exercises/registry';

import { expand, sessionOn, type Challenge, type Goal, type Session } from '@/workout/plan/plan';

export const restLabel = (goal: Goal) => (goal.type === 'seconds' ? `${goal.n}S REST` : 'REST');

export type TrackedSets = ReturnType<typeof trackedSets>;

export function trackedSets(challenge: Challenge) {
  const sets = expand(sessionOn(challenge, firstTrainingDay(challenge))).filter(
    (step) => step.exercise !== 'rest',
  );
  const holds = sets.filter((set) => isHold(set.exercise)).length;
  const tracking =
    holds === sets.length
      ? 'The camera times your hold. Stay in position to keep the clock running.'
      : holds > 0
        ? 'The camera counts full-range reps and times your holds.'
        : 'The camera counts. Only full-range reps score.';
  return { sets, tracking };
}

export type PlanRow = {
  exercise: ExerciseId;
  goal: Goal;
  move?: string;
  preview?: { amount: string; note?: string };
};

export function numeralLabels(row: PlanRow, got: number, days: number, scheduled = false) {
  const unit = isHold(row.exercise) ? 'SECONDS' : 'CLEAN REPS';
  if (got === 0)
    return [
      unit,
      row.preview?.note ??
        (row.preview
          ? 'BUILD UP'
          : scheduled
            ? 'TRAINING DAYS'
            : days > 1
              ? 'EVERY DAY'
              : 'IN ONE GO'),
    ];
  return row.goal.type === 'max' ? [unit, 'YOUR MAX'] : [`OF ${row.goal.n}`, unit];
}

export type PlanView = ReturnType<typeof planView>;

const lowerFirst = (text: string) => text.charAt(0).toLowerCase() + text.slice(1);

export function planView(challenge: Challenge, day?: number) {
  const view = planViewOf(sessionOn(challenge, day ?? firstTrainingDay(challenge)));
  if (day !== undefined) return view;
  let block = 0;
  for (const part of challenge.parts) {
    const rows = part.steps.filter((row) => row.exercise !== 'rest');
    for (const rung of part.ladder ? rungs(part.ladder) : [1]) {
      view.parts[block++].rows.forEach((row, j) => {
        const { goal, test } = rows[j];
        const up = goal.type === 'max' ? 0 : (goal.climb ?? 0) * (rung - 1);
        const span =
          goal.type !== 'max' && goal.last !== undefined
            ? `${goal.n + up} → ${goal.last + up}`
            : null;
        if (span || test)
          row.preview = {
            amount: span ?? (row.goal.type === 'max' ? 'Max' : String(row.goal.n)),
            ...(test && { note: 'LAST DAY: MAX' }),
          };
      });
    }
  }
  return view;
}

export function planViewOf(session: Session) {
  let placement: Placement | null = null;
  const parts = session.map((block, i) => {
    const rests = new Set(
      block.steps.flatMap((step, s) => {
        if (step.exercise !== 'rest') return [];
        const where =
          s < block.steps.length - 1
            ? 'BETWEEN EXERCISES'
            : block.rounds > 1
              ? 'BETWEEN ROUNDS'
              : 'AFTER';
        return [`${restLabel(step.goal)} ${where}`];
      }),
    );
    const label = [
      ...(session.length > 1 ? [`PART ${i + 1}`] : []),
      ...(block.rounds > 1 ? [`${block.rounds} ROUNDS`] : []),
      ...rests,
    ].join(' · ');
    const rows = block.steps.flatMap((step): PlanRow[] => {
      if (step.exercise === 'rest') return [];
      const exercise = EXERCISES[step.exercise];
      let move: string | undefined;
      if (exercise.placement !== placement) {
        move = placement === null ? exercise.place : `Then ${lowerFirst(exercise.place)}`;
        placement = exercise.placement;
      }
      return [{ exercise: step.exercise, goal: step.goal, ...(move && { move }) }];
    });
    return { label, rounds: block.rounds, rows };
  });
  const only = parts.length === 1 && session[0].rounds === 1 ? parts[0].rows : [];
  return {
    parts,
    exercises: [...new Set(parts.flatMap(({ rows }) => rows.map((row) => row.exercise)))],
    single: only.length === 1 ? only[0] : null,
  };
}
