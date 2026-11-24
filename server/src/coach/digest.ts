import type { challengeVersions, runs, sets, workouts } from '../db/schema';
import { askedUpTo, type Amounts } from './amounts';
import { unitOf } from '@/challenges/builder';
import type { LeaveReason } from '@/challenges/leave-reason';
import { WEEKDAYS, WINDOW, type Month } from '@/coach/month';
import { isExerciseId, type ExerciseId } from '@/exercises/registry';
import { addDays, dateParts } from '@/lib/day';
import type { Effort } from '@/workout/effort';
import { reached, readGoal } from '@/workout/plan/plan';
import { readAttempts } from '@/workout/plan/results';

type Kept<T extends { $inferSelect: object }, K extends keyof T['$inferSelect']> = Pick<
  T['$inferSelect'],
  K
>;

export type Training = {
  runs: (Kept<
    typeof runs,
    'id' | 'startedOn' | 'endedOn' | 'endReason' | 'leaveReason' | 'pinnedVersionId'
  > & { currentVersionId: string | null })[];
  versions: Kept<typeof challengeVersions, 'id' | 'name' | 'days' | 'dailyTotal' | 'plan'>[];
  workouts: Kept<typeof workouts, 'id' | 'runId' | 'versionId' | 'day' | 'effort'>[];
  sets: Kept<
    typeof sets,
    'workoutId' | 'exercise' | 'goal' | 'reps' | 'noReps' | 'heldMs' | 'attempts'
  >[];
};

export type ExerciseDigest = Month['exercises'][number] & {
  failedReps: number;
  lastRepsSlower: number | null;
};

export type Digest = Omit<Month, 'exercises'> & {
  challenges: {
    name: string;
    days: number;
    dailyTotal: boolean;
    startedOn: string;
    trainedDays: number;
    workouts: number;
    felt: Record<Effort, number>;
    leftOn: string | null;
    leftBecause: LeaveReason | null;
    plan: unknown;
    asked: Record<string, Amounts>;
  }[];
  exercises: ExerciseDigest[];
};

const SLOWDOWN_REPS = 6;

type Work = {
  day: string;
  runId: string | null;
  exercise: ExerciseId;
  amount: number;
  test: boolean;
  missed: boolean;
  failed: number;
  slower: number | null;
};

const mean = (values: number[]) => values.reduce((sum, n) => sum + n, 0) / values.length;

function median(values: number[]) {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

function slowdown(attempts: unknown) {
  const reps = readAttempts(attempts)
    .filter(({ counted }) => counted)
    .map(({ startMs, endMs }) => endMs - startMs);
  if (reps.length < SLOWDOWN_REPS) return null;
  const third = Math.floor(reps.length / 3);
  return mean(reps.slice(-third)) / mean(reps.slice(0, third));
}

function work(training: Training): Work[] {
  const workouts = new Map(training.workouts.map((workout) => [workout.id, workout]));
  const daily = new Set(training.versions.filter((v) => v.dailyTotal).map(({ id }) => id));
  const logged = training.sets.flatMap((set) => {
    const workout = workouts.get(set.workoutId);
    const goal = readGoal(set.goal);
    const { exercise } = set;
    if (!workout || !goal || !isExerciseId(exercise)) return [];
    const dayKey =
      workout.versionId !== null && daily.has(workout.versionId)
        ? `${workout.runId}/${workout.day}/${exercise}`
        : null;
    return [{ set, workout, goal, exercise, dayKey }];
  });
  const dayTotals = new Map<string, { reps: number; heldMs: number }>();
  for (const { set, dayKey } of logged)
    if (dayKey !== null) {
      const total = dayTotals.get(dayKey) ?? { reps: 0, heldMs: 0 };
      dayTotals.set(dayKey, { reps: total.reps + set.reps, heldMs: total.heldMs + set.heldMs });
    }
  return logged.map(({ set, workout, goal, exercise, dayKey }) => {
    const done = dayKey === null ? set : (dayTotals.get(dayKey) ?? set);
    return {
      day: workout.day,
      runId: workout.runId,
      exercise,
      amount: unitOf(exercise) === 'seconds' ? Math.floor(set.heldMs / 1000) : set.reps,
      test: goal.type === 'max',
      missed: goal.type !== 'max' && !reached(goal, done),
      failed: set.noReps,
      slower: slowdown(set.attempts),
    };
  });
}

const sum = (done: Work[]) => done.reduce((total, { amount }) => total + amount, 0);
const best = (done: Work[]) => (done.length ? Math.max(...done.map(({ amount }) => amount)) : null);
const days = (done: Work[]) => new Set(done.map(({ day }) => day));

function testDays(done: Work[]) {
  const byDay = new Map<string, number>();
  for (const { day, amount, test } of done)
    if (test) byDay.set(day, Math.max(byDay.get(day) ?? 0, amount));
  return [...byDay]
    .map(([day, amount]) => ({ day, amount }))
    .sort((a, b) => a.day.localeCompare(b.day));
}

function exerciseDigest(exercise: ExerciseId, now: Work[], before: Work[]): ExerciseDigest {
  const slower = now.flatMap((set) => (set.slower === null ? [] : [set.slower]));
  return {
    exercise,
    unit: unitOf(exercise),
    sets: now.length,
    total: sum(now),
    totalBefore: sum(before),
    best: best(now),
    bestBefore: best(before),
    tests: testDays([...before, ...now]),
    missedGoals: now.filter(({ missed }) => missed).length,
    failedReps: now.reduce((total, { failed }) => total + failed, 0),
    lastRepsSlower: slower.length ? Math.round(median(slower) * 100) / 100 : null,
  };
}

export function digest(training: Training, today: string): Digest {
  const from = addDays(today, 1 - WINDOW);
  const inWindow = (day: string) => day >= from && day <= today;
  const done = work(training);
  const now = done.filter(({ day }) => inWindow(day));
  const before = done.filter(({ day }) => day >= addDays(from, -WINDOW) && day < from);

  const weekdays = [...days(now)].map((day) => dateParts(day).weekday);
  const timesOn = (weekday: (typeof WEEKDAYS)[number]) =>
    weekdays.filter((other) => other === weekday).length;

  const challenges = training.runs.flatMap((run) => {
    const leftOn = run.endReason === 'left' ? run.endedOn : null;
    const touched =
      inWindow(run.startedOn) ||
      (leftOn !== null && inWindow(leftOn)) ||
      now.some(({ runId }) => runId === run.id);
    if (!touched) return [];
    const ran = training.workouts.filter(({ runId }) => runId === run.id);
    const latest = ran.sort((a, b) => a.day.localeCompare(b.day)).at(-1);
    const felt = (effort: Effort) =>
      ran.filter((workout) => workout.effort === effort && inWindow(workout.day)).length;
    const versionId = latest?.versionId ?? run.pinnedVersionId ?? run.currentVersionId;
    const version = training.versions.find(({ id }) => id === versionId);
    if (!version) return [];
    const trainedDays = days(done.filter(({ runId }) => runId === run.id)).size;
    return {
      name: version.name,
      days: version.days,
      dailyTotal: version.dailyTotal,
      startedOn: run.startedOn,
      trainedDays,
      workouts: ran.filter(({ day }) => inWindow(day)).length,
      felt: { easy: felt('easy'), okay: felt('okay'), hard: felt('hard') },
      leftOn,
      leftBecause: run.leaveReason,
      plan: version.plan,
      asked: askedUpTo(version.plan, version, trainedDays),
    };
  });

  const exercises = [...new Set([...now, ...before].map(({ exercise }) => exercise))];
  const of = (sets: Work[], exercise: string) => sets.filter((set) => set.exercise === exercise);
  return {
    from,
    to: today,
    trainedDays: days(now).size,
    trainedDaysBefore: days(before).size,
    trainedByWeekday: {
      MON: timesOn('MON'),
      TUE: timesOn('TUE'),
      WED: timesOn('WED'),
      THU: timesOn('THU'),
      FRI: timesOn('FRI'),
      SAT: timesOn('SAT'),
      SUN: timesOn('SUN'),
    },
    challenges,
    exercises: exercises.map((exercise) =>
      exerciseDigest(exercise, of(now, exercise), of(before, exercise)),
    ),
  };
}
