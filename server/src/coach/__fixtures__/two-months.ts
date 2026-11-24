import type { Training } from '../digest';
import { addDays } from '@/lib/day';

export const TODAY = '2026-11-23';

const reps = (n: number) => ({ type: 'reps', n });
const seconds = (n: number) => ({ type: 'seconds', n });
const MAX = { type: 'max' };
const rest = (n: number) => ({ exercise: 'rest', goal: seconds(n) });

const basics = (pushups: number) => [
  {
    steps: [
      { exercise: 'squat', goal: reps(25) },
      { exercise: 'pushup', goal: reps(pushups) },
      rest(60),
    ],
    rounds: 3,
  },
  { steps: [{ exercise: 'plank', goal: seconds(45) }], rounds: 1 },
];

const versions: Training['versions'] = [
  { id: 'basics-8', name: 'Basics', days: 30, dailyTotal: false, plan: basics(8) },
  { id: 'basics-12', name: 'Basics, more push-ups', days: 30, dailyTotal: false, plan: basics(12) },
  {
    id: 'test',
    name: 'Max test',
    days: 1,
    dailyTotal: false,
    plan: [
      {
        steps: [{ exercise: 'pushup', goal: MAX }, rest(120), { exercise: 'plank', goal: MAX }],
        rounds: 1,
      },
    ],
  },
  {
    id: 'legs',
    name: 'Leg week',
    days: 7,
    dailyTotal: false,
    plan: [{ steps: [{ exercise: 'lunge', goal: reps(12) }, rest(60)], rounds: 3 }],
  },
];

const run = (
  id: string,
  startedOn: string,
  left: Pick<Training['runs'][number], 'endedOn' | 'leaveReason'> | null = null,
) => ({
  id,
  startedOn,
  endedOn: left?.endedOn ?? null,
  endReason: left ? ('left' as const) : null,
  leaveReason: left?.leaveReason ?? null,
  pinnedVersionId: null,
  currentVersionId: null,
});

const runs: Training['runs'] = [
  run('basics-1', '2026-09-25'),
  run('basics-2', '2026-10-25'),
  run('test-1', '2026-10-20'),
  run('test-2', '2026-11-20'),
  run('legs', '2026-11-10', { endedOn: '2026-11-13', leaveReason: 'too_hard' }),
];

const workouts: Training['workouts'] = [];
const sets: Training['sets'] = [];

function repSet(
  workoutId: string,
  exercise: string,
  goal: object,
  done: number,
  { first, last, failed = 0 }: { first: number; last: number; failed?: number },
) {
  const third = Math.floor(done / 3);
  let at = 0;
  const attempt = (ms: number, counted: boolean) => {
    const startMs = at;
    at += ms;
    return { startMs, bottomMs: null, endMs: at, counted, depth: null, cue: null };
  };
  sets.push({
    workoutId,
    exercise,
    goal,
    reps: done,
    noReps: failed,
    heldMs: 0,
    attempts: [
      ...Array.from({ length: done }, (_, i) => attempt(i < done - third ? first : last, true)),
      ...Array.from({ length: failed }, () => attempt(last, false)),
    ],
  });
}

function hold(workoutId: string, goal: object, held: number) {
  sets.push({
    workoutId,
    exercise: 'plank',
    goal,
    reps: 0,
    noReps: 0,
    heldMs: held * 1000,
    attempts: [],
  });
}

function workout(
  runId: string,
  versionId: string,
  day: string,
  effort: Training['workouts'][number]['effort'] = null,
) {
  const id = `${runId}-${day}`;
  workouts.push({ id, runId, versionId, day, effort });
  return id;
}

const weekday = (day: string) => new Date(`${day}T00:00:00Z`).getUTCDay();

for (let day = '2026-09-25'; day <= TODAY; day = addDays(day, 1)) {
  if (weekday(day) === 0 || weekday(day) === 6) continue;
  const second = day >= '2026-10-25';
  const felt = !second || weekday(day) === 5 ? null : weekday(day) === 1 ? 'easy' : 'okay';
  const id = second
    ? workout('basics-2', 'basics-12', day, felt)
    : workout('basics-1', 'basics-8', day);
  const pushups = second ? 12 : 8;
  for (let round = 0; round < 3; round += 1) {
    repSet(id, 'squat', reps(25), 25, { first: 2000, last: 2000 });
    repSet(id, 'pushup', reps(pushups), pushups, { first: 1500, last: 2100 });
  }
  hold(id, seconds(45), 45);
}

for (const [runId, day, pushups, plank] of [
  ['test-1', '2026-10-20', 14, 60],
  ['test-2', '2026-11-20', 19, 85],
] as const) {
  const id = workout(runId, 'test', day, 'hard');
  repSet(id, 'pushup', MAX, pushups, { first: 1500, last: 2100 });
  hold(id, MAX, plank);
}

for (const [day, felt] of [
  ['2026-11-10', 'hard'],
  ['2026-11-11', 'hard'],
  ['2026-11-12', 'okay'],
  ['2026-11-13', 'hard'],
] as const) {
  const id = workout('legs', 'legs', day, felt);
  repSet(id, 'lunge', reps(12), 12, { first: 2000, last: 3600 });
  repSet(id, 'lunge', reps(12), 9, { first: 2000, last: 3600, failed: 2 });
  repSet(id, 'lunge', reps(12), 7, { first: 2000, last: 3600, failed: 3 });
}

export const TWO_MONTHS: Training = { runs, versions, workouts, sets };

const oneOff = (id: string, name: string, step: object) => ({
  id,
  name,
  days: 1,
  dailyTotal: false,
  plan: [{ steps: [step], rounds: 1 }],
});

export const TURNED_45: Training = {
  runs: [...runs, run('pushups-45', '2026-11-22'), run('plank-45', '2026-11-22')],
  versions: [
    ...versions,
    oneOff('pushups-45', 'Push-ups, turned 45', { exercise: 'pushup', goal: reps(5) }),
    oneOff('plank-45', 'Plank, turned 45', { exercise: 'plank', goal: seconds(20) }),
  ],
  workouts: [
    ...workouts,
    {
      id: 'pushups-45',
      runId: 'pushups-45',
      versionId: 'pushups-45',
      day: '2026-11-22',
      effort: 'easy',
    },
    { id: 'plank-45', runId: 'plank-45', versionId: 'plank-45', day: '2026-11-22', effort: 'easy' },
  ],
  sets: [
    ...sets,
    {
      workoutId: 'pushups-45',
      exercise: 'pushup',
      goal: reps(5),
      reps: 5,
      noReps: 0,
      heldMs: 0,
      attempts: [],
    },
    {
      workoutId: 'plank-45',
      exercise: 'plank',
      goal: seconds(20),
      reps: 0,
      noReps: 0,
      heldMs: 20_000,
      attempts: [],
    },
  ],
};
