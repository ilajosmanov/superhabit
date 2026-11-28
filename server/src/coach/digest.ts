import type { challengeVersions, runs, sets, workouts } from '../db/schema';
import { amountsOf, sessionsUpTo } from './amounts';
import { unitOf } from '@/challenges/builder';
import type { LeaveReason } from '@/challenges/leave-reason';
import { WEEKDAYS, WINDOW, type Month } from '@/coach/month';
import { isExerciseId, type ExerciseId } from '@/exercises/registry';
import { addDays, dateParts } from '@/lib/day';
import type { Effort } from '@/workout/effort';
import { reached, readGoal } from '@/workout/plan/plan';
import { readAttempts, trainedSet } from '@/workout/plan/results';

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

type Numbers = Month['exercises'][number];
type Split = { goalSet: number | null; limitSet: number | null };
export type Asked = { set: number | null; day: number };

export type ExerciseDigest = Omit<Numbers, 'days'> &
  Split & {
    goalSetBefore: number | null;
    limitSetBefore: number | null;
    days: (Numbers['days'][number] & Split)[];
    failedReps: number;
    lastRepsSlower: number | null;
    asked: Asked | null;
    lastGoal: number | null;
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
    asked: Partial<Record<ExerciseId, Asked>>;
  }[];
  exercises: ExerciseDigest[];
};

const SLOWDOWN_REPS = 6;
const ONE_OFF = 2;

type Work = {
  day: string;
  runId: string | null;
  workoutId: string;
  exercise: ExerciseId;
  amount: number;
  asked: number | null;
  test: boolean;
  limit: boolean;
  missed: boolean;
  dayKey: string | null;
  trained: boolean;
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
    const test = goal.type === 'max';
    const missed = !test && !reached(goal, done);
    return {
      day: workout.day,
      runId: workout.runId,
      workoutId: workout.id,
      exercise,
      amount: unitOf(exercise) === 'seconds' ? Math.floor(set.heldMs / 1000) : set.reps,
      asked: goal.type === 'max' ? null : goal.n,
      test,
      limit: test || (dayKey === null && missed),
      missed,
      dayKey,
      trained: trainedSet(set),
      failed: set.noReps,
      slower: slowdown(set.attempts),
    };
  });
}

const sum = (done: Work[]) => done.reduce((total, { amount }) => total + amount, 0);
const best = (done: Work[]) => (done.length ? Math.max(...done.map(({ amount }) => amount)) : null);
const days = (done: Work[]) => new Set(done.flatMap(({ day, trained }) => (trained ? [day] : [])));
const split = (done: Work[]) => ({
  goalSet: best(done.filter(({ limit }) => !limit)),
  limitSet: best(done.filter(({ limit }) => limit)),
});

const larger = (a: number | null, b: number | null) =>
  a === null ? b : b === null ? a : Math.max(a, b);

const most = (all: Map<ExerciseId, Asked>, exercise: ExerciseId, { set, day }: Asked) => {
  const so = all.get(exercise);
  all.set(exercise, so ? { set: larger(so.set, set), day: Math.max(so.day, day) } : { set, day });
};

const goalsOf = (sets: Work[]) => sets.reduce((total, { asked }) => total + (asked ?? 0), 0);

function askedOf(done: Work[], all = new Map<ExerciseId, Asked>()) {
  for (const sets of Map.groupBy(done, ({ day, exercise }) => `${day} ${exercise}`).values()) {
    const each = sets.filter(({ asked, dayKey }) => asked !== null && dayKey === null);
    const runs = [...Map.groupBy(each, ({ runId }) => runId).values()].map((run) =>
      Math.max(...[...Map.groupBy(run, ({ workoutId }) => workoutId).values()].map(goalsOf)),
    );
    const daily = new Map(
      sets.flatMap(({ asked, dayKey }) =>
        asked === null || dayKey === null ? [] : [[dayKey, asked] as const],
      ),
    );
    const day = [...runs, ...daily.values()].reduce((total, n) => total + n, 0);
    const set = each.length ? Math.max(...each.map(({ asked }) => asked ?? 0)) : null;
    if (day > 0) most(all, sets[0].exercise, { set, day });
  }
  return all;
}

function testDays(done: Work[]) {
  const byDay = new Map<string, number>();
  for (const { day, amount, test } of done)
    if (test) byDay.set(day, Math.max(byDay.get(day) ?? 0, amount));
  return [...byDay]
    .map(([day, amount]) => ({ day, amount }))
    .sort((a, b) => a.day.localeCompare(b.day));
}

function daysOf(done: Work[]) {
  return [...Map.groupBy(done, ({ day }) => day)]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([day, sets]) => ({
      day,
      best: Math.max(...sets.map(({ amount }) => amount)),
      ...split(sets),
      reached: sets
        .filter(
          (set, i) =>
            !set.test &&
            (set.dayKey === null || sets.findIndex(({ dayKey }) => dayKey === set.dayKey) === i),
        )
        .map(({ missed }) => !missed),
    }));
}

function exerciseDigest(
  exercise: ExerciseId,
  now: Work[],
  before: Work[],
  counted: Work[],
): ExerciseDigest {
  const slower = now.flatMap((set) => (set.slower === null ? [] : [set.slower]));
  const trained = daysOf(now);
  const { goalSet, limitSet } = split(before);
  return {
    exercise,
    unit: unitOf(exercise),
    sets: now.length,
    total: sum(now),
    totalBefore: sum(before),
    best: best(now),
    bestBefore: best(before),
    ...split(now),
    goalSetBefore: goalSet,
    limitSetBefore: limitSet,
    tests: testDays([...before, ...now]),
    missedGoals: trained.flatMap(({ reached }) => reached).filter((done) => !done).length,
    days: trained,
    failedReps: now.reduce((total, { failed }) => total + failed, 0),
    lastRepsSlower: slower.length ? Math.round(median(slower) * 100) / 100 : null,
    asked: askedOf(counted).get(exercise) ?? null,
    lastGoal: daysOf(counted).findLast(({ goalSet }) => goalSet !== null)?.goalSet ?? null,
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

  const trainedWorkouts = new Set(
    done.flatMap(({ workoutId, trained }) => (trained ? [workoutId] : [])),
  );
  const runs = training.runs.flatMap((run) => {
    const ended = run.endReason === 'left' && run.endedOn !== null && run.endedOn <= today;
    const trained = training.workouts.some(({ runId }) => runId === run.id);
    if (ended && !trained && run.leaveReason === null) return [];
    const followed = training.runs.some(
      (other) =>
        other.id !== run.id &&
        other.currentVersionId === run.currentVersionId &&
        other.startedOn >= run.startedOn,
    );
    const quit = ended && (run.leaveReason !== null || !followed);
    const leftOn = quit ? run.endedOn : null;
    const touched =
      inWindow(run.startedOn) ||
      (leftOn !== null && inWindow(leftOn)) ||
      now.some(({ runId }) => runId === run.id);
    if (!touched) return [];
    const ran = training.workouts.filter(({ runId, day }) => runId === run.id && day <= today);
    const latest = ran.sort((a, b) => a.day.localeCompare(b.day)).at(-1);
    const felt = (effort: Effort) =>
      ran.filter((workout) => workout.effort === effort && inWindow(workout.day)).length;
    const counted = ran.filter(({ id, day }) => trainedWorkouts.has(id) && inWindow(day));
    const versionId = latest?.versionId ?? run.pinnedVersionId ?? run.currentVersionId;
    const version = training.versions.find(({ id }) => id === versionId);
    if (!version) return [];
    const sets = done.filter(({ runId, day }) => runId === run.id && day <= today);
    const asked = new Map<ExerciseId, Asked>();
    for (const [exercise, { set, day }] of amountsOf(sessionsUpTo(version.plan, version, 1)))
      most(asked, exercise, { set: version.dailyTotal ? null : set, day });
    const challenge = {
      name: version.name,
      days: version.days,
      dailyTotal: version.dailyTotal,
      startedOn: run.startedOn,
      trainedDays: days(sets).size,
      workouts: counted.length,
      felt: { easy: felt('easy'), okay: felt('okay'), hard: felt('hard') },
      leftOn,
      leftBecause: leftOn === null ? null : run.leaveReason,
      plan: version.plan,
      asked: Object.fromEntries(askedOf(sets, asked)),
    };
    const trainedIn = new Set(counted.map(({ day }) => day)).size;
    return [{ id: run.id, challenge, trainedIn }];
  });
  const challenges = runs.map(({ challenge }) => challenge);

  const countedOf = (exercise: ExerciseId) => {
    const having = runs.filter(({ challenge }) => exercise in challenge.asked);
    const regular = having.filter(({ trainedIn }) => trainedIn > ONE_OFF);
    const counted = new Set((regular.length ? regular : having).map(({ id }) => id));
    return now.filter(
      (set) => set.exercise === exercise && set.runId !== null && counted.has(set.runId),
    );
  };

  const exercises = [...new Set([...now, ...before].map(({ exercise }) => exercise))];
  const of = (sets: Work[], exercise: string) => sets.filter((set) => set.exercise === exercise);
  return {
    from,
    to: today,
    trainedDays: days(now).size,
    trainedDaysBefore: days(before).size,
    trainedOn: [...days(now)].sort(),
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
      exerciseDigest(exercise, of(now, exercise), of(before, exercise), countedOf(exercise)),
    ),
  };
}
