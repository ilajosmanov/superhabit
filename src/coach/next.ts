import { z } from 'zod';

import { draftFor, suggestionSchema } from './challenge';
import type { Month } from './month';
import type { Profile } from './profile';
import { addDays } from '@/lib/day';
import { validateChallenge } from '@/workout/plan/plan';

export const nextSchema = z.strictObject({
  suggestions: z.array(suggestionSchema).min(1).max(3),
});
export type Next = z.infer<typeof nextSchema>;

export const nextOf = (month: Month, profile: Profile) =>
  nextSchema.superRefine(({ suggestions }, context) => {
    for (const [index, suggestion] of suggestions.entries()) {
      for (const [step, { exercise }] of suggestion.plan.steps.entries())
        if (profile.avoid.includes(exercise))
          context.addIssue({
            code: 'custom',
            path: ['suggestions', index, 'plan', 'steps', step, 'exercise'],
            message: `${exercise} is one they avoid`,
          });
      if (!suggestionSchema.safeParse(suggestion).success) continue;
      const draft = draftFor(
        suggestion,
        { daysAWeek: profile.daysAWeek, trainedByWeekday: month.trainedByWeekday },
        addDays(month.to, 1),
      );
      for (const problem of validateChallenge(draft))
        context.addIssue({
          code: 'custom',
          path: ['suggestions', index],
          message: `on ${profile.daysAWeek} days a week: ${problem}`,
        });
    }
  });
