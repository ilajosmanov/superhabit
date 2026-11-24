import type { Suggestion } from './challenge';
import { unitOf } from '@/challenges/builder';
import { EXERCISES, type ExerciseId } from '@/exercises/registry';
import { capitalise } from '@/lib/text';
import { rungCount } from '@/workout/plan/resolve';

export type PlanRow = { exercise: ExerciseId; name: string; amount: string; note: string | null };

const ORDER = { up: 'LADDER UP', down: 'LADDER DOWN', updown: 'LADDER UP AND BACK' } as const;

const unit = (exercise: ExerciseId) => (unitOf(exercise) === 'seconds' ? 'SEC' : 'REPS');
const span = (exercise: ExerciseId, from: number, to: number | null) =>
  `${to === null ? from : `${from} → ${to}`} ${unit(exercise)}`;
const named = (exercise: ExerciseId) => capitalise(EXERCISES[exercise].name);

export function planLines({ plan, rest }: Suggestion): { label: string; rows: PlanRow[] } {
  if (plan.shape === 'ladder') {
    const rungs = rungCount({ shape: plan.order, top: plan.top });
    return {
      label: [ORDER[plan.order], `${rungs} RUNGS`, ...(rest > 0 ? [`${rest}S REST`] : [])].join(
        ' · ',
      ),
      rows: plan.steps.map(({ exercise, first, climb }) => {
        const top = first + climb * (plan.top - 1);
        return {
          exercise,
          name: named(exercise),
          amount: plan.order === 'down' ? span(exercise, top, first) : span(exercise, first, top),
          note: `${climb} ${plan.order === 'down' ? 'LESS' : 'MORE'} EACH RUNG`,
        };
      }),
    };
  }
  return {
    label: [
      plan.rounds === 1 ? '1 ROUND' : `${plan.rounds} ROUNDS`,
      ...(rest > 0 && plan.rounds > 1 ? [`${rest}S REST`] : []),
    ].join(' · '),
    rows: plan.steps.map(({ exercise, amount, growTo, test }) => ({
      exercise,
      name: named(exercise),
      amount: span(exercise, amount, growTo),
      note:
        [growTo !== null && 'GROWS EACH DAY', test && 'LAST DAY: MAX']
          .filter(Boolean)
          .join(' · ') || null,
    })),
  };
}
