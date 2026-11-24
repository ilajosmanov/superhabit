import { z } from 'zod';

import { monthSchema } from './month';
import { nextOf, nextSchema } from './next';
import { profileSchema } from './profile';
import { reviewOf, reviewSchema } from './review';

export const reportSchema = z.object({
  writtenOn: z.iso.date(),
  month: monthSchema,
  review: reviewSchema,
  next: nextSchema.extend({ profile: profileSchema }).nullable(),
});
export type Report = z.infer<typeof reportSchema>;

export function readReport(json: unknown): Report | null {
  const parsed = reportSchema.safeParse(json);
  if (!parsed.success) return null;
  const { month, review, next } = parsed.data;
  if (!reviewOf(month).safeParse(review).success) return null;
  if (next && !nextOf(month, next.profile).safeParse({ suggestions: next.suggestions }).success)
    return null;
  return parsed.data;
}
