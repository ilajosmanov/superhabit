import { z } from 'zod';

import { monthSchema } from './month';
import { joinable, keptNextSchema } from './next';
import { profileSchema } from './profile';
import { drawnReview, keptReviewSchema } from './review';

export const WRITING_TIMEOUT = 120_000;

export const reportSchema = z.object({
  id: z.int(),
  writtenOn: z.iso.date(),
  month: monthSchema,
  review: keptReviewSchema,
  next: keptNextSchema.extend({ profile: profileSchema }).nullable(),
});
export type Report = z.infer<typeof reportSchema>;

export function readReport(json: unknown): Report | null {
  const parsed = reportSchema.safeParse(json);
  if (!parsed.success) return null;
  const { month, review, next } = parsed.data;
  if (!drawnReview(month).safeParse(review).success) return null;
  const { suggestions } = next ?? {};
  if (
    next &&
    !keptNextSchema.superRefine(joinable(month, next.profile)).safeParse({ suggestions }).success
  )
    return null;
  return parsed.data;
}
