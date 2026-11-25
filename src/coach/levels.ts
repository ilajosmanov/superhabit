import type { ExerciseId } from '@/exercises/registry';

export const TOP_LEVEL = 5;

// shortcut: these level numbers are a first guess the owner has not confirmed, replace them once they are agreed
export const LEVELS: Record<ExerciseId, readonly [number, number, number, number, number]> = {
  pushup: [5, 10, 20, 30, 45],
  squat: [10, 20, 30, 45, 60],
  'side-squat': [10, 20, 30, 45, 60],
  situp: [8, 15, 25, 35, 50],
  lunge: [6, 12, 20, 30, 40],
  'glute-bridge': [10, 20, 30, 40, 50],
  'leg-raise': [5, 10, 15, 22, 30],
  'jumping-jack': [20, 40, 60, 80, 100],
  burpee: [3, 8, 15, 22, 30],
  plank: [20, 45, 75, 120, 180],
  'side-plank': [15, 30, 45, 60, 90],
  'wall-sit': [20, 40, 60, 90, 120],
};

export function levelOf(exercise: ExerciseId, best: number): number {
  const marks = [0, ...LEVELS[exercise]];
  const above = marks.findIndex((mark) => best < mark);
  if (above === -1) return TOP_LEVEL;
  const below = marks[above - 1] ?? 0;
  return above - 1 + (best - below) / ((marks[above] ?? below) - below);
}
