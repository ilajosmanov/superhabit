import { z } from 'zod';

import { exerciseId } from './month';

const count = z.int().nonnegative();

export const historySchema = z.object({
  months: z.array(
    z.object({
      month: z.string().regex(/^\d{4}-\d{2}$/),
      trainedDays: count,
      workouts: count,
      reps: count,
      heldSeconds: count,
      exercises: z.array(
        z.object({ exercise: exerciseId, unit: z.enum(['reps', 'seconds']), best: count }),
      ),
    }),
  ),
  reviews: z.array(
    z.object({
      id: z.string().min(1),
      writtenOn: z.iso.date(),
      trainedDays: count,
      focus: z.string().min(1),
    }),
  ),
});
export type History = z.infer<typeof historySchema>;
