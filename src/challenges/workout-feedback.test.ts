import { expect, it } from 'vite-plus/test';

import { workoutFeedback, type Reaction } from './workout-feedback';

it('sends nothing until tracking is rated, then the words as an extra', () => {
  const details = { exercises: 'squat' };
  const check = (reaction: Reaction | null, comment: string) =>
    workoutFeedback({ reaction, comment, details });
  expect(check(null, 'It missed my squats.')).toBeNull();
  expect(check('Good', '')).toMatchObject({
    message: 'Tracking: Good',
    tags: { 'feedback.tracking': 'Good' },
  });
  expect(check('Bad', 'It missed my squats.')).toEqual({
    source: 'workout',
    message: 'Tracking: Bad\n\nIt missed my squats.',
    tags: { 'feedback.tracking': 'Bad' },
    details,
  });
});
