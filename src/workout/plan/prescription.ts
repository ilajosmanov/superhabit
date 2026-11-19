import type { ExerciseId } from '@/exercises/registry';

export type Goal = { type: 'reps'; n: number } | { type: 'seconds'; n: number } | { type: 'max' };
type RestGoal = Extract<Goal, { type: 'seconds' | 'max' }>;
export type ExerciseStep = { exercise: ExerciseId; goal: Goal };
type RestStep = { exercise: 'rest'; goal: RestGoal };
export type Step = ExerciseStep | RestStep;
export type Block = { steps: readonly [Step, ...Step[]]; rounds: number };
export type Session = readonly [Block, ...Block[]];
export type PartGoal =
  | { type: 'reps'; n: number; last?: number; climb?: number }
  | { type: 'seconds'; n: number; last?: number; climb?: number }
  | { type: 'max' };
export type PartExercise = { exercise: ExerciseId; goal: PartGoal; test?: true };
export type PartStep = PartExercise | RestStep;
export type Ladder = { shape: 'up' | 'updown' | 'down'; top: number };
export type PartDefaults = { climbs?: true; grows?: true; test?: true };
export type Part = { steps: readonly [PartStep, ...PartStep[]]; defaults?: PartDefaults } & (
  | { rounds: number; ladder?: never }
  | { ladder: Ladder; rounds?: never }
);
export type Parts = readonly [Part, ...Part[]];
export type ScheduledDay = 'training' | 'rest';
export type Challenge = {
  name: string;
  days: number;
  restartOnMiss: boolean;
  dailyTotal: boolean;
  parts: Parts;
  schedule?: readonly ScheduledDay[];
};
