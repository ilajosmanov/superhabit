import { t } from 'i18next';

import {
  EXERCISES,
  type BodyPart,
  type Phase,
  type Progress,
  type ExerciseId,
} from '@/exercises/registry';
import { exerciseCount, exerciseText } from '@/workout/exercise-words';

import type { FlatSteps, Goal } from '@/workout/plan/plan';

const ENCOURAGE_EVERY = 5;

export function repPhrase(
  prev: { reps: number; noReps: number },
  next: { reps: number; noReps: number },
  cues?: readonly string[],
): string | null {
  if (next.reps > prev.reps)
    return next.reps % ENCOURAGE_EVERY === 0
      ? t('coach:keepGoing', { count: next.reps })
      : String(next.reps);
  if (next.noReps > prev.noReps) return cues?.[0] ? exerciseText(cues[0]) : t('coach:deeper');
  return null;
}

type Next = { rest: number | null } | { what: string; place: string | null };

export function setPhrase(done: string, next: Next | null): string {
  if (!next) return t('coach:workoutDone', { done });
  if ('rest' in next)
    return next.rest === null
      ? t('coach:setDoneRest', { done })
      : t('coach:setDoneRestFor', { done, count: next.rest });
  if (next.place === null) return t('coach:next', { done, what: next.what });
  return t('coach:setDoneNext', { done, what: next.what, place: next.place });
}

type Upcoming = { name: string | null; goal: Goal; place: string | null };

export function endPhrase(amount: string, next: Upcoming | null, cue: string | null): string {
  const text = setPhrase(
    amount,
    !next
      ? null
      : next.name === null
        ? { rest: next.goal.type === 'seconds' ? next.goal.n : null }
        : {
            what:
              next.goal.type === 'reps'
                ? exerciseCount(next.name, next.goal.n)
                : next.goal.type === 'seconds'
                  ? t('coach:nextSeconds', {
                      count: next.goal.n,
                      exercise: exerciseText(next.name),
                    })
                  : exerciseText(next.name),
            place: next.place,
          },
  );
  return cue ? t('coach:withCue', { cue: exerciseText(cue), text }) : text;
}

export const startPhrase = (prev: Phase, next: Phase) =>
  prev === 'waiting' && next !== 'waiting' ? t('coach:go') : null;

export function framePhrase(missing: readonly BodyPart[]): string | null {
  const [part] = missing;
  return part ? t(`coach:outOfFrame.${part}`) : null;
}

export function completedSetPhrase(
  step: { exercise: ExerciseId; goal: Goal },
  tally: Progress,
  next: FlatSteps[number] | undefined,
) {
  const exercise = EXERCISES[step.exercise];
  const heldS = Math.floor(tally.heldMs / 1000);
  const amount =
    exercise.kind === 'hold' ? t('coach:seconds', { count: heldS }) : String(tally.reps);
  const upcoming = next
    ? {
        name: next.exercise === 'rest' ? null : EXERCISES[next.exercise].name,
        goal: next.goal,
        place:
          next.exercise === 'rest' || exercise.placement === EXERCISES[next.exercise].placement
            ? null
            : exerciseText(EXERCISES[next.exercise].place),
      }
    : null;
  const cue = step.goal.type === 'max' && tally.broken ? (tally.lastRep?.cues[0] ?? null) : null;
  return endPhrase(amount, upcoming, cue);
}
