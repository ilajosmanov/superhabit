import { expect, it } from 'vite-plus/test';

import { countAnswers, pickAccuracy, workoutFeedback, type Reaction } from './workout-feedback';

it('combines count problems in chip order but keeps Right and Not sure on their own', () => {
  const answers = countAnswers(true, true);
  const pick = (picked: string[], answer: string) => pickAccuracy(answers, picked, answer);
  // Tapped holds-first, sent reps-first: either order is one answer.
  const both = pick(pick(['Right'], 'Time too short'), 'Missed reps');
  expect(both).toEqual(['Missed reps', 'Time too short']);
  expect(pick(both, 'Not sure')).toEqual(['Not sure']);
  expect(pick(both, 'Missed reps')).toEqual(['Time too short']);
});

it('sends nothing until tracking is rated, then the count and words as extras', () => {
  const details = { exercises: 'squat' };
  const check = (reaction: Reaction | null, accuracy: string[], comment: string) =>
    workoutFeedback({ reaction, accuracy, comment, details });
  expect(check(null, ['Missed reps'], 'It missed my squats.')).toBeNull();
  expect(check('Good', [], '')).toMatchObject({
    message: 'Tracking: Good',
    tags: { 'feedback.tracking': 'Good', 'feedback.accuracy': 'Unanswered' },
  });
  expect(check('Bad', ['Missed reps', 'Time too short'], 'It missed my squats.')).toEqual({
    source: 'workout',
    message: 'Tracking: Bad\n\nAccuracy: Missed reps, Time too short\n\nIt missed my squats.',
    tags: { 'feedback.tracking': 'Bad', 'feedback.accuracy': 'Missed reps, Time too short' },
    details,
  });
});
