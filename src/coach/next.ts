import { z } from 'zod';

import { draftFor, keptSuggestionSchema, suggestionSchema, type Suggestion } from './challenge';
import type { Month } from './month';
import type { Profile } from './profile';
import { addDays } from '@/lib/day';
import { validateChallenge } from '@/workout/plan/plan';

export const MOST_CHALLENGES = 4;

const nextWith = (suggestion: typeof suggestionSchema) =>
  z.strictObject({ suggestions: z.array(suggestion).min(1).max(MOST_CHALLENGES) });

export const nextSchema = nextWith(suggestionSchema);
export const keptNextSchema = nextWith(keptSuggestionSchema);
export type Next = z.infer<typeof nextSchema>;

export const onTheirDays = (month: Month, profile: Profile) => (suggestion: Suggestion) =>
  draftFor(
    suggestion,
    { daysAWeek: profile.daysAWeek, trainedByWeekday: month.trainedByWeekday },
    addDays(month.to, 1),
  );

export const joinable =
  (month: Month, profile: Profile, suggestion = keptSuggestionSchema) =>
  ({ suggestions }: Next, context: z.RefinementCtx) => {
    for (const [index, one] of suggestions.entries()) {
      if (!suggestion.safeParse(one).success) continue;
      for (const problem of validateChallenge(onTheirDays(month, profile)(one)))
        context.addIssue({
          code: 'custom',
          path: ['suggestions', index],
          message: `on ${profile.daysAWeek} days a week: ${problem}`,
        });
    }
  };

export const nextOf = (month: Month, profile: Profile) =>
  nextSchema.superRefine((next, context) => {
    for (const [index, { plan }] of next.suggestions.entries())
      for (const [step, { exercise }] of plan.steps.entries())
        if (profile.avoid.includes(exercise))
          context.addIssue({
            code: 'custom',
            path: ['suggestions', index, 'plan', 'steps', step, 'exercise'],
            message: `${exercise} is one they avoid`,
          });
    joinable(month, profile, suggestionSchema)(next, context);
  });
