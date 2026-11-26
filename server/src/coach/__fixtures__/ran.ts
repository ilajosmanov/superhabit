import type { Training } from '../digest';
import type { LeaveReason } from '@/challenges/leave-reason';
import { addDays } from '@/lib/day';

export type Logged = { exercise: string; goal: object; reps?: number; heldMs?: number };
export type Ran = {
  plan: object;
  dailyTotal?: boolean;
  left?: { on: string; because: LeaveReason };
  on: Record<string, Logged[]>;
};

export const daysFrom = (from: string, count: number, step = 1) =>
  Array.from({ length: count }, (_, i) => addDays(from, i * step));

export const each = (on: string[], logged: Logged[]) =>
  Object.fromEntries(on.map((day) => [day, logged]));

export const ran = (all: Record<string, Ran>): Training => ({
  runs: Object.entries(all).map(([id, { on, left }]) => ({
    id,
    startedOn: Object.keys(on).sort()[0] ?? left?.on ?? '2026-10-25',
    endedOn: left?.on ?? null,
    endReason: left ? 'left' : null,
    leaveReason: left?.because ?? null,
    pinnedVersionId: null,
    currentVersionId: id,
  })),
  versions: Object.entries(all).map(([id, { plan, dailyTotal = false }]) => ({
    id,
    name: id,
    days: 30,
    dailyTotal,
    plan,
  })),
  workouts: Object.entries(all).flatMap(([id, { on }]) =>
    Object.keys(on).map((day) => ({
      id: `${id}-${day}`,
      runId: id,
      versionId: id,
      day,
      effort: null,
    })),
  ),
  sets: Object.entries(all).flatMap(([id, { on }]) =>
    Object.entries(on).flatMap(([day, logged]) =>
      logged.map(({ exercise, goal, reps = 0, heldMs = 0 }) => ({
        workoutId: `${id}-${day}`,
        exercise,
        goal,
        reps,
        noReps: 0,
        heldMs,
        attempts: [],
      })),
    ),
  ),
});
