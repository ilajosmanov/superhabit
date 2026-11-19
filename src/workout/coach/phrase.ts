import {
  EXERCISES,
  type BodyPart,
  type Phase,
  type Progress,
  type ExerciseId,
} from '@/exercises/registry';

import type { FlatSteps, Goal } from '@/workout/plan/plan';

const ENCOURAGE_EVERY = 5;

export function repPhrase(
  prev: { reps: number; noReps: number },
  next: { reps: number; noReps: number },
  cues?: readonly string[],
): string | null {
  if (next.reps > prev.reps)
    return next.reps % ENCOURAGE_EVERY === 0 ? `${next.reps}, keep going` : String(next.reps);
  if (next.noReps > prev.noReps) return cues?.[0] ?? 'Deeper';
  return null;
}

type Next = { rest: number | null } | { what: string; place: string | null };

export function setPhrase(done: string, next: Next | null): string {
  if (!next) return `${done}. Workout done.`;
  if ('rest' in next)
    return next.rest === null
      ? `${done}, set done. Rest.`
      : `${done}, set done. Rest ${next.rest} seconds.`;
  if (next.place === null) return `${done}. Next, ${next.what}.`;
  return `${done}, set done. Next, ${next.what}. ${next.place}.`;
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
                ? `${next.goal.n} ${next.name}`
                : next.goal.type === 'seconds'
                  ? `${next.name} ${next.goal.n} seconds`
                  : next.name,
            place: next.place,
          },
  );
  return cue ? `${cue}. ${text}` : text;
}

export const startPhrase = (prev: Phase, next: Phase) =>
  prev === 'waiting' && next !== 'waiting' ? 'Go' : null;

export function framePhrase(missing: readonly BodyPart[]): string | null {
  const [part] = missing;
  return part ? `Your ${part} ${part === 'head' ? 'is' : 'are'} out of frame` : null;
}

export function completedSetPhrase(
  step: { exercise: ExerciseId; goal: Goal },
  tally: Progress,
  next: FlatSteps[number] | undefined,
) {
  const exercise = EXERCISES[step.exercise];
  const heldS = Math.floor(tally.heldMs / 1000);
  const amount =
    exercise.kind === 'hold'
      ? `${heldS} ${heldS === 1 ? 'second' : 'seconds'}`
      : String(tally.reps);
  const upcoming = next
    ? {
        name: next.exercise === 'rest' ? null : EXERCISES[next.exercise].name,
        goal: next.goal,
        place:
          next.exercise === 'rest' || exercise.placement === EXERCISES[next.exercise].placement
            ? null
            : EXERCISES[next.exercise].place,
      }
    : null;
  const cue = step.goal.type === 'max' && tally.broken ? (tally.lastRep?.cues[0] ?? null) : null;
  return endPhrase(amount, upcoming, cue);
}
