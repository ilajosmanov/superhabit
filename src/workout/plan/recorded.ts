import type { Challenge, Session, Step } from './prescription';
import type { LoggedSet } from './logged-set';
import { expand } from './expand';
import { sessionOn } from './resolve';
import { firstTrainingDay, isRestDay } from './schedule';
import { workoutResults } from './results';

/** A saved try's goals are authoritative; calendar edits may have changed its run-day number. */
export function recordedSession(
  challenge: Pick<Challenge, 'parts' | 'days' | 'schedule'>,
  sets: readonly LoggedSet[],
  day: number,
): Session {
  // Unreached sets use the try's day when valid for its version, otherwise its first training day.
  const usable =
    Number.isInteger(day) && day >= 1 && day <= challenge.days && !isRestDay(challenge, day);
  const session = sessionOn(challenge, usable ? day : firstTrainingDay(challenge));
  const results = workoutResults(expand(session), sets);
  let exercise = 0;
  const blocks = session.flatMap((block) => {
    const rounds = Array.from({ length: block.rounds }, () => {
      const stepOn = (step: Step): Step =>
        step.exercise === 'rest' ? step : { ...step, goal: results[exercise++].goal };
      const [first, ...remaining] = block.steps;
      return [stepOn(first), ...remaining.map(stepOn)] satisfies readonly [Step, ...Step[]];
    });
    // Rounds logged with the same goals stay one block, so the day still reads "5 ROUNDS".
    const same = rounds.every((steps) => JSON.stringify(steps) === JSON.stringify(rounds[0]));
    return same
      ? [{ rounds: block.rounds, steps: rounds[0] }]
      : rounds.map((steps) => ({ rounds: 1, steps }));
  });
  const last = blocks.at(-1);
  if (last?.rounds === 1 && last.steps.at(-1)?.exercise === 'rest') {
    const [first, ...rest] = last.steps.slice(0, -1);
    if (first) blocks[blocks.length - 1] = { rounds: 1, steps: [first, ...rest] };
  }
  const [first, ...rest] = blocks;
  if (!first) throw new Error('a recorded workout needs a part');
  return [first, ...rest];
}
