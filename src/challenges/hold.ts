import { EXERCISES, type ExerciseId } from '@/exercises/registry';

export const isHold = (exercise: ExerciseId) => EXERCISES[exercise].kind === 'hold';
