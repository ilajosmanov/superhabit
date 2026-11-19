import { z } from 'zod';

const EFFORT: Record<string, { met: number; perRep?: number }> = {
  squat: { met: 3.8, perRep: 2.57 },
  'side-squat': { met: 3.8, perRep: 2.57 },
  pushup: { met: 3.8, perRep: 3.4 },
  situp: { met: 3.8, perRep: 2.6 },
  lunge: { met: 3.8, perRep: 3.97 },
  'glute-bridge': { met: 2.8, perRep: 3.2 },
  'leg-raise': { met: 2.8, perRep: 5.37 },
  'jumping-jack': { met: 7.5, perRep: 1.03 },
  burpee: { met: 7.5, perRep: 6.9 },
  plank: { met: 2.8 },
  'side-plank': { met: 2.8 },
  'wall-sit': { met: 2.8 },
};
const SQUAT = 3.8 * 2.57;

export const RATES = Object.entries(EFFORT).map(([exercise, { met, perRep }]) => ({
  exercise,
  per: perRep ? ('rep' as const) : ('10 s' as const),
  points: Math.round(((met * (perRep ?? 10)) / SQUAT) * 10) / 10,
}));

export const STREAK_BONUS = 0.05;
export const STREAK_CAP = 11;

const goal = z.object({
  type: z.enum(['reps', 'seconds', 'max']),
  n: z.number().nonnegative().optional(),
});

export type ScoredSet = {
  day: string;
  exercise: string;
  goal: unknown;
  reps: number;
  heldMs: number;
};

function setPoints({ exercise, goal: raw, reps, heldMs }: Omit<ScoredSet, 'day'>) {
  if (!Object.hasOwn(EFFORT, exercise)) return 0;
  const effort = EFFORT[exercise];
  const parsed = goal.safeParse(raw);
  const cap = (type: 'reps' | 'seconds') =>
    parsed.success && parsed.data.type === type ? (parsed.data.n ?? Infinity) : Infinity;
  const seconds = effort.perRep
    ? Math.min(reps, cap('reps')) * effort.perRep
    : Math.min(heldMs / 1000, cap('seconds'));
  return (effort.met * seconds) / SQUAT;
}

export function weekPoints(
  scored: readonly ScoredSet[],
  kept: ReadonlySet<string>,
  rest: ReadonlySet<string> = new Set(),
) {
  const total = scored.reduce((sum, set) => sum + bonused(set, kept, rest), 0);
  return Math.round(total);
}

function bonused(set: ScoredSet, kept: ReadonlySet<string>, rest: ReadonlySet<string>) {
  try {
    return setPoints(set) * (1 + STREAK_BONUS * (streakOn(set.day, kept, rest) - 1));
  } catch {
    return 0;
  }
}

function streakOn(day: string, kept: ReadonlySet<string>, rest: ReadonlySet<string>) {
  let count = 1;
  for (let previous = addDays(day, -1); count < STREAK_CAP; previous = addDays(previous, -1)) {
    if (kept.has(previous)) count++;
    else if (!rest.has(previous)) break;
  }
  return count;
}

export function addDays(day: string, n: number) {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + n);
  return date.toISOString().slice(0, 10);
}
