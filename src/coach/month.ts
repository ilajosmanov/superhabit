import { z } from 'zod';

import { EXERCISES, isExerciseId } from '@/exercises/registry';

export const WINDOW = 30;
export const MIN_TRAINED_DAYS = 3;
export const WEEKDAYS = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'] as const;

export const exerciseId = z.enum(Object.keys(EXERCISES).filter(isExerciseId));

const count = z.int().nonnegative();

export const monthSchema = z.object({
  from: z.iso.date(),
  to: z.iso.date(),
  trainedDays: count,
  trainedDaysBefore: count,
  trainedByWeekday: z.record(z.enum(WEEKDAYS), count),
  exercises: z.array(
    z.object({
      exercise: exerciseId,
      unit: z.enum(['reps', 'seconds']),
      sets: count,
      total: count,
      totalBefore: count,
      best: count.nullable(),
      bestBefore: count.nullable(),
      missedGoals: count,
      tests: z.array(z.object({ day: z.iso.date(), amount: count })),
    }),
  ),
});
export type Month = z.infer<typeof monthSchema>;
