import { EXERCISES, type ExerciseId } from '@/exercises/registry';
import { capitalise } from '@/lib/text';

import { defineChallenge, MAX } from '@/workout/plan/plan';

export const ONE_GO: readonly ExerciseId[] = [
  'pushup',
  'squat',
  'plank',
  'situp',
  'lunge',
  'glute-bridge',
  'jumping-jack',
  'leg-raise',
  'wall-sit',
  'side-plank',
  'burpee',
];

export const oneGo = (exercise: ExerciseId) =>
  defineChallenge({
    name: capitalise(EXERCISES[exercise].name),
    days: 1,
    restartOnMiss: false,
    dailyTotal: false,
    parts: [{ steps: [{ exercise, goal: MAX }], rounds: 1 }],
  });
