import { z } from 'zod';
import { EXERCISES, isExerciseId, type ExerciseId } from '@/exercises/registry';
import type { Challenge, PartExercise, PartGoal, Session } from './prescription';
import { resolve, rungCount } from './resolve';
import { flatten, positiveInteger } from './expand';
import { trainingDays } from './schedule';

/** The most sets (exercise steps) one workout may hold; the server refuses a bigger workout. */
export const MAX_SETS = 200;
/** The longest challenge; the server refuses a longer one, so a run's calendar stays cheap to walk. */
export const MAX_DAYS = 365;
/** Bounds fixed endpoints and every resolved rung target, in reps or seconds. */
export const MAX_GOAL = 10_000;
/** The fewest training days a row needs: a test 2; growth 2 before any test, so 3 with one. */
export const trainingDaysNeeded = (grows: boolean, test: boolean) =>
  (grows ? 2 : 1) + (test ? 1 : 0);
const daysNeeded = (row: PartExercise) =>
  trainingDaysNeeded(
    row.goal.type !== 'max' && 'last' in row.goal && row.goal.last !== undefined,
    row.test === true,
  );

/** The fewest training days the challenge's rows allow: what a calendar may not rest below. */
export const minTrainingDays = (c: Pick<Challenge, 'parts'>) =>
  Math.max(
    1,
    ...c.parts.flatMap((part) =>
      part.steps.flatMap((row) => (row.exercise === 'rest' ? [] : [daysNeeded(row)])),
    ),
  );

const goalNumber = z.number().int().positive().max(MAX_GOAL);

/** Sets one workout of the session logs (rests log none), counted without expanding the rounds. */
export const setsIn = (session: Session) =>
  session.reduce(
    (sum, block) => sum + block.rounds * block.steps.filter((s) => s.exercise !== 'rest').length,
    0,
  );

/** Report every invalid goal, round count and rest join in a session. */
export function validate(session: Session): string[] {
  // Checked before flattening: a synced plan of 1000 rounds of many steps must not be expanded. Rests
  // never sit side by side, so a valid workout has at most one per set.
  const steps = session.reduce((sum, block) => sum + block.rounds * block.steps.length, 0);
  if (setsIn(session) > MAX_SETS || steps > 2 * MAX_SETS) {
    return [`a workout holds at most ${MAX_SETS} sets`];
  }
  const problems: string[] = [];
  session.forEach((block, blockIndex) => {
    if (!positiveInteger(block.rounds)) {
      problems.push(`block ${blockIndex + 1}: rounds must be an integer >= 1`);
    }
    block.steps.forEach(({ exercise, goal }, stepIndex) => {
      const at = `block ${blockIndex + 1} step ${stepIndex + 1}`;
      if (goal.type !== 'max' && !positiveInteger(goal.n)) {
        problems.push(`${at}: ${goal.type} must be an integer >= 1`);
      }
      if (goal.type !== 'max' && positiveInteger(goal.n) && goal.n > MAX_GOAL)
        problems.push(`${at}: goal must be at most ${MAX_GOAL}`);
      if (exercise === 'rest' || goal.type === 'max') return;
      const hold = EXERCISES[exercise].kind === 'hold';
      if (hold && goal.type === 'reps') {
        problems.push(`${at}: ${exercise} takes seconds or max, not reps`);
      } else if (!hold && goal.type === 'seconds') {
        problems.push(`${at}: ${exercise} takes reps or max, not seconds`);
      }
    });
  });

  let previousRest = false;
  flatten(session).forEach((step, index) => {
    const rest = step.exercise === 'rest';
    if (rest && index === 0) problems.push('session must start with an exercise, not rest');
    if (rest && previousRest) {
      problems.push(`block ${step.block} round ${step.round}: two rests in a row`);
    }
    previousRest = rest;
  });
  // The run drops the final rest, so a list of the plan would show a rest that never happens.
  const last = session[session.length - 1];
  if (last.rounds === 1 && last.steps[last.steps.length - 1].exercise === 'rest') {
    problems.push('session must end with an exercise, not rest');
  }
  return problems;
}

const maxGoal = z.strictObject({ type: z.literal('max') });
const secondsGoal = z.strictObject({ type: z.literal('seconds'), n: goalNumber });
export const goalSchema = z.union([
  maxGoal,
  secondsGoal,
  z.strictObject({ type: z.literal('reps'), n: goalNumber }),
]);
const exerciseSchema = z.custom<ExerciseId>(isExerciseId);
const stepSchema = z.union([
  z.strictObject({ exercise: exerciseSchema, goal: goalSchema }),
  z.strictObject({ exercise: z.literal('rest'), goal: z.union([maxGoal, secondsGoal]) }),
]);
const blockSchema = z.strictObject({
  steps: z.tuple([stepSchema], stepSchema),
  // shortcut: at most 1000 rounds; raise when a real plan needs more.
  rounds: z.number().int().positive().max(1000),
});
export const sessionSchema = z.tuple([blockSchema], blockSchema);

const numericGoal = (type: 'reps' | 'seconds') =>
  z.strictObject({
    type: z.literal(type),
    n: goalNumber,
    last: goalNumber.optional(),
  });
const partGoal = z.union([
  maxGoal,
  numericGoal('reps'),
  numericGoal('seconds'),
  z.strictObject({ type: z.enum(['rung', 'opposite']), step: goalNumber }),
]);
const partStep = z.union([
  z.strictObject({ exercise: exerciseSchema, goal: partGoal, test: z.literal(true).optional() }),
  z.strictObject({ exercise: z.literal('rest'), goal: z.union([maxGoal, secondsGoal]) }),
]);
const stepsSchema = z.tuple([partStep], partStep);
const partSchema = z.union([
  // shortcut: at most 1000 rounds, raise when a real plan needs more.
  z.strictObject({ steps: stepsSchema, rounds: z.number().int().positive().max(1000) }),
  z.strictObject({
    steps: stepsSchema,
    ladder: z.strictObject({
      shape: z.enum(['up', 'updown', 'down']),
      top: z.number().int().min(2),
    }),
  }),
]);
export const partsSchema = z.tuple([partSchema], partSchema);
export type PlanSettings = Pick<Challenge, 'parts' | 'days' | 'schedule' | 'dailyTotal'>;

/** The same complete prescription rules apply to authored and stored challenges. */
export function validateChallenge(c: PlanSettings): string[] {
  const problems: string[] = [];
  const parsed = partsSchema.safeParse(c.parts);
  if (!parsed.success)
    problems.push(
      ...parsed.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`),
    );
  if (!positiveInteger(c.days) || c.days > MAX_DAYS)
    problems.push(`days must be an integer from 1 to ${MAX_DAYS}`);
  if (
    c.schedule &&
    (c.schedule.length !== c.days ||
      !c.schedule.includes('training') ||
      c.schedule.some((day) => day !== 'training' && day !== 'rest'))
  ) {
    problems.push(
      'schedule needs one training or rest entry per day and at least one training day',
    );
  }
  if (problems.length) return problems;
  const training = trainingDays(c);
  let sets = 0;
  let steps = 0;
  for (const part of c.parts) {
    steps += (part.ladder ? rungCount(part.ladder) : part.rounds) * part.steps.length;
    sets +=
      (part.ladder ? rungCount(part.ladder) : part.rounds) *
      part.steps.filter((s) => s.exercise !== 'rest').length;
    // A ladder climbs: every row follows the rung, but a hold may stay at fixed seconds (a plank after
    // every rung of push-ups). Fixed reps or Max would make it plain sets under another name.
    const climbs = (g: PartGoal) => g.type === 'rung' || g.type === 'opposite';
    if (part.ladder && !part.steps.some((s) => s.exercise !== 'rest' && climbs(s.goal)))
      problems.push('a ladder needs a row that follows the rung');
    for (const row of part.steps) {
      if (row.exercise === 'rest') continue;
      const goal = row.goal;
      if (part.ladder && (goal.type === 'reps' || goal.type === 'max'))
        problems.push('a ladder row follows the rung, or holds for fixed seconds');
      if (part.ladder && goal.type === 'seconds' && goal.last !== undefined)
        problems.push('a ladder is the same every day');
      if (row.test && (part.ladder || training < daysNeeded(row)))
        problems.push('test needs at least 2 training days and a fixed part');
      if (row.test && row.goal.type === 'max') problems.push('a Max goal is already a test');
      if (goal.type === 'rung' || goal.type === 'opposite') {
        if (!part.ladder) problems.push('rung and opposite goals need a ladder part');
        else if (part.ladder.top * goal.step > MAX_GOAL)
          problems.push(`ladder targets must be at most ${MAX_GOAL}`);
      } else if (goal.type !== 'max' && goal.last !== undefined) {
        if (goal.last < goal.n) problems.push('growth endpoint must be at least the starting goal');
        if (training < daysNeeded(row))
          problems.push('growth needs at least 2 training days before any test');
      }
    }
  }
  if (sets > MAX_SETS || steps > 2 * MAX_SETS)
    problems.push(`a workout holds at most ${MAX_SETS} sets`);
  if (c.dailyTotal) {
    const [part] = c.parts;
    const [row] = part.steps;
    if (
      c.parts.length !== 1 ||
      part.ladder ||
      part.rounds !== 1 ||
      part.steps.length !== 1 ||
      row.exercise === 'rest'
    ) {
      problems.push('daily total needs exactly one exercise set, one part, one round and no rest');
    }
    if (row.goal.type === 'max') problems.push('daily total cannot have a MAX goal');
    if (row.exercise !== 'rest' && row.test) problems.push('daily total cannot have a test');
  }
  // Check the bounded resolved shape once: growth and test goals never change set indexes or joins.
  if (!problems.length) problems.push(...validate(resolve(c, 1)));
  return problems;
}
