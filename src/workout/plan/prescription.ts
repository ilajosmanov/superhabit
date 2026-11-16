import type { ExerciseId } from '@/exercises/registry';

export type Goal = { type: 'reps'; n: number } | { type: 'seconds'; n: number } | { type: 'max' };
type RestGoal = Extract<Goal, { type: 'seconds' | 'max' }>;
export type ExerciseStep = { exercise: ExerciseId; goal: Goal };
type RestStep = { exercise: 'rest'; goal: RestGoal };
export type Step = ExerciseStep | RestStep;
export type Block = { steps: readonly [Step, ...Step[]]; rounds: number };
export type Session = readonly [Block, ...Block[]];
/**
 * Authored targets. A number may grow over the training days to `last`, and in a ladder climb by
 * `climb` each rung: n = first rung on the day + climb × (rung − 1). Max neither grows nor climbs.
 */
export type PartGoal =
  | { type: 'reps'; n: number; last?: number; climb?: number }
  | { type: 'seconds'; n: number; last?: number; climb?: number }
  | { type: 'max' };
export type PartExercise = { exercise: ExerciseId; goal: PartGoal; test?: true };
export type PartStep = PartExercise | RestStep;
export type Ladder = { shape: 'up' | 'updown' | 'down'; top: number };
/** What the builder gives the part's exercises unless one differs; running a part never reads it. */
export type PartDefaults = { climbs?: true; grows?: true; test?: true };
export type Part = { steps: readonly [PartStep, ...PartStep[]]; defaults?: PartDefaults } & (
  | { rounds: number; ladder?: never }
  | { ladder: Ladder; rounds?: never }
);
export type Parts = readonly [Part, ...Part[]];
/** Calendar days, distinct from timed rests inside a session. */
export type ScheduledDay = 'training' | 'rest';
export type Challenge = {
  name: string;
  days: number;
  restartOnMiss: boolean;
  /** Every done workout of the day adds up toward the one set's target. */
  dailyTotal: boolean;
  parts: Parts;
  /** Explicit calendar, one entry per day. Absent means the session is due every day. */
  schedule?: readonly ScheduledDay[];
};
