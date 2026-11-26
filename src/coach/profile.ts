import { z } from 'zod';

import { ONE_GO } from '@/challenges/one-go';

export const GOALS = ['stronger', 'endurance', 'habit'] as const;
export const MINUTES = [10, 20, 30, 45] as const;

export const offered = z.enum(ONE_GO);

export const profileSchema = z.strictObject({
  goal: z.enum(GOALS),
  daysAWeek: z.int().min(2).max(7),
  minutes: z.literal(MINUTES),
  avoid: z
    .array(offered)
    .max(ONE_GO.length - 1)
    .refine((avoid) => new Set(avoid).size === avoid.length, 'an exercise is avoided twice'),
});
export type Profile = z.infer<typeof profileSchema>;
