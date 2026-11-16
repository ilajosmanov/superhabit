import type { ExerciseStep, Session, Step } from './prescription';

/** Block and round numbers are 1-based. */
type FlatStep = Step & { block: number; round: number; rounds: number };
export type FlatSteps = readonly [ExerciseStep & FlatStep, ...FlatStep[]];

export const positiveInteger = (n: number) => Number.isInteger(n) && n >= 1;

export function flatten(session: Session): FlatStep[] {
  const steps: FlatStep[] = [];
  session.forEach((block, index) => {
    // Invalid rounds are reported by validate; never iterate an invalid bound (especially Infinity).
    if (!positiveInteger(block.rounds)) return;
    for (let round = 1; round <= block.rounds; round += 1) {
      for (const step of block.steps) {
        steps.push({ ...step, block: index + 1, round, rounds: block.rounds });
      }
    }
  });
  return steps;
}

/** Expand blocks and rounds of a validated session, dropping only the final rest of the whole session. */
export function expand(session: Session): FlatSteps {
  const steps = flatten(session);
  if (steps.at(-1)?.exercise === 'rest') steps.pop();
  const [first, ...remaining] = steps;
  // Never true after validate; it narrows the first step to an exercise without a type assertion.
  if (!first || first.exercise === 'rest') throw new Error('session must start with an exercise');
  return [first, ...remaining];
}
