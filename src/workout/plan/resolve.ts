import { EXERCISES } from '@/exercises/registry';
import type { Challenge, Goal, Ladder, PartExercise, Session, Step } from './prescription';
import { trainingDays } from './schedule';

type Prescription = Pick<Challenge, 'parts' | 'days' | 'schedule'>;

export const rungCount = ({ shape, top }: Ladder) => (shape === 'updown' ? top * 2 - 1 : top);

export function rungs(ladder: Ladder): number[] {
  const up = Array.from({ length: ladder.top }, (_, i) => i + 1);
  if (ladder.shape === 'down') return up.reverse();
  return ladder.shape === 'updown' ? [...up, ...up.slice(0, -1).reverse()] : up;
}

function goalOn(
  row: PartExercise,
  trainingDay: number,
  trainingDays: number,
  rung: number,
  top: number,
): Goal {
  const goal = row.goal;
  if (row.test && trainingDay === trainingDays) return { type: 'max' };
  if (goal.type === 'rung' || goal.type === 'opposite') {
    return {
      type: EXERCISES[row.exercise].kind === 'hold' ? 'seconds' : 'reps',
      n: (goal.type === 'rung' ? rung : top + 1 - rung) * goal.step,
    };
  }
  if (goal.type === 'max') return { type: 'max' };
  const end = trainingDays - (row.test ? 1 : 0);
  return {
    type: goal.type,
    n:
      goal.last === undefined
        ? goal.n
        : Math.round(goal.n + ((goal.last - goal.n) * (trainingDay - 1)) / (end - 1)),
  };
}

/** Resolve a validated prescription by training-day ordinal; used once by whole-challenge validation. */
export function resolve(c: Prescription, trainingDay: number): Session {
  const training = trainingDays(c);
  const blocks = c.parts.flatMap((part) => {
    const stepsOn = (rung = 1): readonly [Step, ...Step[]] => {
      const stepOn = (row: (typeof part.steps)[number]): Step =>
        row.exercise === 'rest'
          ? { exercise: 'rest', goal: row.goal }
          : {
              exercise: row.exercise,
              goal: goalOn(row, trainingDay, training, rung, part.ladder?.top ?? 1),
            };
      const [first, ...remaining] = part.steps;
      return [stepOn(first), ...remaining.map(stepOn)];
    };
    return part.ladder
      ? rungs(part.ladder).map((rung) => ({ rounds: 1, steps: stepsOn(rung) }))
      : [{ rounds: part.rounds, steps: stepsOn() }];
  });
  // Ladder closing rests separate rungs and parts; only the workout's final closing rest is omitted.
  const lastPart = c.parts.at(-1);
  const last = blocks.at(-1);
  if (lastPart?.ladder && last?.steps.at(-1)?.exercise === 'rest') {
    const [first, ...rest] = last.steps.slice(0, -1);
    if (first) blocks[blocks.length - 1] = { ...last, steps: [first, ...rest] };
  }
  const [first, ...rest] = blocks;
  if (!first) throw new Error('a challenge needs a part');
  return [first, ...rest];
}

/** Day is a 1-based run day, including recovery. Rest and out-of-range days cannot run. */
export function sessionOn(c: Prescription, day: number): Session {
  if (!Number.isInteger(day) || day < 1 || day > c.days)
    throw new Error('day is outside the challenge');
  if (c.schedule?.[day - 1] === 'rest') throw new Error('rest days have no session');
  const trainingDay =
    c.schedule?.slice(0, day).filter((entry) => entry === 'training').length ?? day;
  return resolve(c, trainingDay);
}
