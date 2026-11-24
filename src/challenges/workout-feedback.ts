import type { Feedback } from '@/components/feedback';

export const REACTIONS = ['Bad', 'Okay', 'Good'] as const;
export type Reaction = (typeof REACTIONS)[number];

export function workoutFeedback(answers: {
  reaction: Reaction | null;
  comment: string;
  details: Record<string, string>;
}): Feedback | null {
  const { reaction, comment, details } = answers;
  if (!reaction) return null;
  return {
    source: 'workout',
    message: [`Tracking: ${reaction}`, comment].filter(Boolean).join('\n\n'),
    tags: { 'feedback.tracking': reaction },
    details,
  };
}
