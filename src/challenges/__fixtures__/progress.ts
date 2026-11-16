import { readSets } from '@/workout/plan/logged-set';
import type { ProgressInput, Workout } from '@/challenges/progress';
import type { LoggedSet } from '@/workout/plan/logged-set';
import { reps } from '@/workout/plan/plan';

export const input: ProgressInput = {
  run: {
    id: 'run',
    startedOn: '2026-11-01',
    endedOn: null,
    endReason: null,
    pinnedVersionId: null,
  },
  version: {
    id: 'v1',
    days: 3,
    dailyTotal: false,
    restartOnMiss: true,
    parts: [{ steps: [{ exercise: 'pushup', goal: reps(500) }], rounds: 1 }],
  },
  versions: [],
  workouts: [],
  sets: readSets([]),
};
export const workout = (
  id: string,
  startedAt: number,
  changes: Partial<Workout> = {},
): Workout => ({
  id,
  startedAt,
  runId: 'run',
  versionId: 'v1',
  day: '2026-11-01',
  status: 'done',
  ...changes,
});
export const set = (workoutId: string, n: number, changes: Partial<LoggedSet> = {}): LoggedSet => ({
  id: `${workoutId}:${changes.planStep ?? 0}`,
  workoutId,
  planStep: 0,
  exercise: 'pushup',
  goal: reps(500),
  reps: n,
  heldMs: 0,
  startedAt: 0,
  endedAt: 0,
  ...changes,
});

/** Mon done, Tue missed, Wed restarted, Thu partial; Friday's edit changes calendar numbering. */
const growingVersion: ProgressInput['version'] = {
  ...input.version,
  parts: [{ rounds: 1, steps: [{ exercise: 'pushup', goal: { type: 'reps', n: 10, last: 30 } }] }],
};
export const editedGrowth: ProgressInput = {
  ...input,
  run: { ...input.run, startedOn: '2026-11-09' },
  version: { ...growingVersion, id: 'v2', days: 7, restartOnMiss: false },
  versions: [growingVersion],
  workouts: [
    workout('mon', 1, { day: '2026-11-09' }),
    workout('wed', 2, { day: '2026-11-11' }),
    workout('thu', 3, { day: '2026-11-12' }),
  ],
  sets: readSets([
    set('mon', 10, { goal: reps(10) }),
    set('wed', 10, { goal: reps(10) }),
    set('thu', 10, { goal: reps(20) }),
  ]),
};
