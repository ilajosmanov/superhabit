import type { Feedback } from '@/components/feedback';

export const REACTIONS = ['Bad', 'Okay', 'Good'] as const;
export type Reaction = (typeof REACTIONS)[number];

export function countAnswers(reps: boolean, holds: boolean): string[] {
  return [
    'Right',
    ...(reps ? ['Missed reps', 'Extra reps'] : []),
    ...(holds ? ['Time too short', 'Time too long'] : []),
    'Not sure',
  ];
}

export function pickAccuracy(answers: string[], picked: string[], answer: string): string[] {
  const alone = (a: string) => a === 'Right' || a === 'Not sure';
  const next = picked.includes(answer)
    ? picked.filter((a) => a !== answer)
    : alone(answer)
      ? [answer]
      : [...picked.filter((a) => !alone(a)), answer];
  return answers.filter((a) => next.includes(a));
}

export function workoutFeedback(answers: {
  reaction: Reaction | null;
  accuracy: string[];
  comment: string;
  details: Record<string, string>;
}): Feedback | null {
  const { reaction, comment, details } = answers;
  if (!reaction) return null;
  const accuracy = answers.accuracy.join(', ');
  return {
    source: 'workout',
    message: [`Tracking: ${reaction}`, accuracy && `Accuracy: ${accuracy}`, comment]
      .filter(Boolean)
      .join('\n\n'),
    tags: { 'feedback.tracking': reaction, 'feedback.accuracy': accuracy || 'Unanswered' },
    details,
  };
}
