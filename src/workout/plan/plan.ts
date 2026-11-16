import type { Progress } from '@/exercises/registry';
import type { Challenge, Goal, Session } from './prescription';
import { goalSchema, partsSchema, sessionSchema, validate, validateChallenge } from './validation';
import { z } from 'zod';

export type {
  Goal,
  ExerciseStep,
  Step,
  Block,
  Session,
  PartGoal,
  PartDefaults,
  PartExercise,
  PartStep,
  Ladder,
  Part,
  Parts,
  ScheduledDay,
  Challenge,
} from './prescription';
export { expand, type FlatSteps } from './expand';
export { sessionOn } from './resolve';
export {
  MAX_DAYS,
  MAX_SETS,
  MAX_GOAL,
  minTrainingDays,
  trainingDaysNeeded,
  setsIn,
  validate,
  validateChallenge,
} from './validation';

export const reps = (n: number): Goal => ({ type: 'reps', n });
export const seconds = (n: number) => ({ type: 'seconds', n }) as const;
export const MAX = { type: 'max' } as const;

/** A goal in its own unit, as cards and lists show it: "×25", "60S", "MAX". */
export const goalLabel = (goal: Goal) =>
  goal.type === 'reps' ? `×${goal.n}` : goal.type === 'seconds' ? `${goal.n}S` : 'MAX';

/** A logged goal is always resolved, never a growth or ladder formula. */
export const readGoal = (json: unknown): Goal | null => goalSchema.safeParse(json).data ?? null;

/** Read a plain runnable session (also used by the explicit-rung constructors). */
export function readPlan(json: unknown): Session | null {
  const parsed = sessionSchema.safeParse(json);
  return parsed.success && validate(parsed.data).length === 0 ? parsed.data : null;
}

const scheduledPlanSchema = z.strictObject({
  type: z.literal('scheduled'),
  session: partsSchema,
  schedule: z.array(z.enum(['training', 'rest'])).min(1),
});

/** Stored arrays and envelopes share the complete authored challenge validation. */
export function readChallengePlan(
  json: unknown,
  days: number,
  dailyTotal: boolean,
): Pick<Challenge, 'parts' | 'schedule'> | null {
  const array = partsSchema.safeParse(json);
  const envelope = array.success ? null : scheduledPlanSchema.safeParse(json);
  const plan = array.success
    ? { parts: array.data }
    : envelope?.success
      ? { parts: envelope.data.session, schedule: envelope.data.schedule }
      : null;
  return plan && validateChallenge({ ...plan, days, dailyTotal }).length === 0 ? plan : null;
}

export const storedPlan = ({ parts, schedule }: Pick<Challenge, 'parts' | 'schedule'>) =>
  schedule ? { type: 'scheduled' as const, session: parts, schedule } : parts;

export function defineChallenge(c: Challenge): Challenge {
  const problems = validateChallenge(c);
  if (problems.length) throw new Error(problems.join('\n'));
  return c;
}

/** A rep or seconds goal reached; an open-ended one never is. */
export const reached = (goal: Goal, { reps, heldMs }: Pick<Progress, 'reps' | 'heldMs'>) =>
  goal.type === 'reps' ? reps >= goal.n : goal.type === 'seconds' && heldMs >= goal.n * 1000;

/** A live set is over: its goal reached, or an open-ended one broken off. */
export const done = (goal: Goal, p: Progress) =>
  goal.type === 'max' ? p.broken : reached(goal, p);
