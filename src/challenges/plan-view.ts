import { firstTrainingDay } from '@/workout/plan/schedule';
import { isHold } from './hold';
import { rungs } from '@/workout/plan/resolve';
import { EXERCISES, type ExerciseId, type Placement } from '@/exercises/registry';

import { expand, sessionOn, type Challenge, type Goal, type Session } from '@/workout/plan/plan';

/** A rest step in mono labels: "30S REST". */
export const restLabel = (goal: Goal) => (goal.type === 'seconds' ? `${goal.n}S REST` : 'REST');

export type TrackedSets = ReturnType<typeof trackedSets>;

/** A challenge's exercise sets in session order, and how the camera tracks them, as the page says it. */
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

/** An exercise step as the plan lists it, goal per round; `move` is where the phone goes first, when it moves. */
export type PlanRow = {
  exercise: ExerciseId;
  goal: Goal;
  move?: string;
  /** Authored endpoints and test day, shown before joining instead of one resolved day's number. */
  preview?: { amount: string; note?: string };
};

/** The unit and meaning beside a one-exercise session's numeral. */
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

/**
 * The session as the challenge page lists it: each block as a part whose label says its rounds and rest
 * once, its exercise rows (each done `rounds` times, rows in order within a round, as the run goes), and
 * a phone line wherever the phone moves. `single` is the one row of a
 * one-exercise, one-round session, which the page shows as a numeral.
 */
export function planView(challenge: Challenge, day?: number) {
  const view = planViewOf(sessionOn(challenge, day ?? firstTrainingDay(challenge)));
  if (day !== undefined) return view;
  let block = 0;
  for (const part of challenge.parts) {
    const rows = part.steps.filter((row) => row.exercise !== 'rest');
    for (const rung of part.ladder ? rungs(part.ladder) : [1]) {
      view.parts[block++].rows.forEach((row, j) => {
        const { goal, test } = rows[j];
        // A climbing row's growth moves its first rung; this rung is that plus the climbs below it.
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

/** A resolved plan, including recorded goals on historical tries. */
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
    /** Each exercise once, in the order you first do it. */
    exercises: [...new Set(parts.flatMap(({ rows }) => rows.map((row) => row.exercise)))],
    single: only.length === 1 ? only[0] : null,
  };
}
