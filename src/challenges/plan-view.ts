import { t } from 'i18next';
import { exerciseText } from '@/workout/exercise-words';
import { firstTrainingDay } from '@/workout/plan/schedule';
import { isHold } from './hold';
import { rungs } from '@/workout/plan/resolve';
import { EXERCISES, type ExerciseId, type Placement } from '@/exercises/registry';

import { expand, sessionOn, type Challenge, type Goal, type Session } from '@/workout/plan/plan';

export const restLabel = (goal: Goal) =>
  goal.type === 'seconds'
    ? t('challenges:plan.restFor', { count: goal.n })
    : t('challenges:plan.rest');

export type TrackedSets = ReturnType<typeof trackedSets>;

export function trackedSets(challenge: Challenge) {
  const sets = expand(sessionOn(challenge, firstTrainingDay(challenge))).filter(
    (step) => step.exercise !== 'rest',
  );
  const holds = sets.filter((set) => isHold(set.exercise)).length;
  const tracking =
    holds === sets.length
      ? t('challenges:plan.trackHold')
      : holds > 0
        ? t('challenges:plan.trackMixed')
        : t('challenges:plan.trackReps');
  return { sets, tracking };
}

export type PlanRow = {
  exercise: ExerciseId;
  goal: Goal;
  move?: string;
  preview?: { amount: string; note?: string };
};

export function numeralLabels(row: PlanRow, got: number, days: number, scheduled = false) {
  const unit = isHold(row.exercise) ? t('challenges:plan.seconds') : t('challenges:plan.cleanReps');
  if (got === 0)
    return [
      unit,
      row.preview?.note ??
        (row.preview
          ? t('challenges:plan.buildUp')
          : scheduled
            ? t('challenges:plan.trainingDays')
            : days > 1
              ? t('challenges:plan.everyDay')
              : t('challenges:plan.inOneGo')),
    ];
  return row.goal.type === 'max'
    ? [unit, t('challenges:plan.yourMax')]
    : [t('challenges:plan.ofGoal', { count: row.goal.n }), unit];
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
            amount:
              span ?? (row.goal.type === 'max' ? t('challenges:plan.max') : String(row.goal.n)),
            ...(test && { note: t('challenges:plan.lastDayMax') }),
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
            ? t('challenges:plan.betweenExercises')
            : block.rounds > 1
              ? t('challenges:plan.betweenRounds')
              : t('challenges:plan.after');
        return [t('challenges:plan.restWhere', { rest: restLabel(step.goal), where })];
      }),
    );
    const label = [
      ...(session.length > 1 ? [t('challenges:plan.part', { number: i + 1 })] : []),
      ...(block.rounds > 1 ? [t('challenges:catalog.rounds', { count: block.rounds })] : []),
      ...rests,
    ].join(' · ');
    const rows = block.steps.flatMap((step): PlanRow[] => {
      if (step.exercise === 'rest') return [];
      const exercise = EXERCISES[step.exercise];
      const place = exerciseText(exercise.place);
      let move: string | undefined;
      if (exercise.placement !== placement) {
        move = placement === null ? place : t('challenges:plan.then', { place: lowerFirst(place) });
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
