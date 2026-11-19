import { and, eq, inArray, lt, notExists, sql } from 'drizzle-orm';
import Constants from 'expo-constants';

import { transact } from '@/storage/changes';
import { db, type Transaction } from '@/storage/database';
import { enqueue } from '@/storage/outbox';
import { outbox, sets, workouts } from '@/storage/schema';
import { deleteTraces, deleteVideos, listVideos, removeVideos } from '@/storage/set-files';
import { discardTraceWrites } from '@/workout/capture/recorder-file';
import { discardVideoWrites } from '@/workout/capture/camcorder';
import { addDays, today, type Day } from '@/lib/day';
import { readAttempts, type StepResult } from '@/workout/plan/results';

/** The run and version a workout counts toward; both null for a free log (one go at an exercise). */
export type LogTarget = { runId: string | null; versionId: string | null };

/** A workout as it opens: where and when it started, never recomputed. */
export function workoutStart(id: string, target: LogTarget, now: Date) {
  return {
    id,
    ...target,
    day: today(now),
    startedAt: now.getTime(),
    tzOffsetMin: -now.getTimezoneOffset(),
    tz: Intl.DateTimeFormat().resolvedOptions().timeZone,
    appVersion: Constants.expoConfig?.version ?? 'unknown',
  };
}

/** Writes a finished set, opening its workout with the first one. */
export function logSet(workout: ReturnType<typeof workoutStart>, set: StepResult) {
  transact((tx) => {
    tx.insert(workouts)
      .values({ ...workout, status: 'open' })
      .onConflictDoNothing({ target: workouts.id })
      .run();
    tx.insert(sets)
      .values({
        id: set.id,
        workoutId: set.workoutId,
        planStep: set.planStep,
        exercise: set.exercise,
        goal: set.goal,
        reps: set.reps,
        noReps: set.noReps,
        heldMs: set.heldMs,
        startedAt: set.startedAt,
        endedAt: set.endedAt,
        counterVersion: set.counterVersion,
        attempts: set.attempts,
        // shortcut: the set's stats are a display string for now; store their numbers when history needs them.
        metrics: null,
      })
      .run();
  }, set.workoutId);
}

/**
 * Done: the open workout is kept, ended at `endedAt`, and queued for the server with its sets. A second
 * Done changes nothing.
 */
export function saveWorkout(workoutId: string, endedAt = Date.now()) {
  transact((tx) => {
    const saved = tx
      .update(workouts)
      .set({ status: 'done', endedAt })
      .where(and(eq(workouts.id, workoutId), eq(workouts.status, 'open')))
      .returning()
      .all();
    if (saved.length === 0) return;
    const workout = tx.query.workouts
      .findFirst({ where: { id: workoutId }, with: { sets: true } })
      .sync();
    if (workout) queueDone(tx, workout);
  }, workoutId);
}

/** A saved workout with its sets, as the server keeps it. */
const queueDone = (tx: Transaction, workout: { id: string }) =>
  enqueue(tx, { entity: 'workout', entityId: workout.id, op: 'done', data: { workout } });

/** Every saved workout, queued again for an account whose server has none (`bootstrap/start-over`). */
export function queueAllWorkouts(tx: Transaction) {
  const saved = tx.query.workouts
    .findMany({ where: { status: 'done' }, with: { sets: true } })
    .sync();
  for (const workout of saved) queueDone(tx, workout);
}

/** Throws an open workout away with its sets; a saved one is never touched. */
export function discardWorkout(workoutId: string, unwritten: readonly StepResult[] = []) {
  const workout = db().select().from(workouts).where(eq(workouts.id, workoutId)).get();
  if (workout?.status === 'done') return;
  const rows = db().select({ id: sets.id }).from(sets).where(eq(sets.workoutId, workoutId)).all();
  // Its sets go with it (the foreign key cascades).
  transact(
    (tx) =>
      tx
        .delete(workouts)
        .where(and(eq(workouts.id, workoutId), eq(workouts.status, 'open')))
        .run(),
    workoutId,
  );
  // After the rows: a workout still offered for Save must keep its recordings.
  const ids = [...rows, ...unwritten].map((set) => set.id);
  discardTraceWrites(ids);
  for (const id of ids) {
    try {
      deleteTraces([id]);
    } catch (error) {
      console.warn('[log] could not delete discarded traces', error);
    }
  }
  try {
    discardVideoWrites(ids);
    deleteVideos(ids);
  } catch (error) {
    console.warn('[log] could not delete discarded videos', error);
  }
}

/** The open workout: at most one is open at a time. */
export const openWorkout = () =>
  db().query.workouts.findFirst({ where: { status: 'open' }, columns: { id: true } });

/** The workout a session left open (the app closed before Done), or null. */
export const findOpenWorkout = () => openWorkout().sync() ?? null;

/**
 * Saves a workout left open, ended when its last set ended (not now: the app was closed since). The last
 * set is the furthest in the plan, not the latest clock time: the phone's clock can go back mid-workout.
 */
export function saveOpenWorkout(id: string) {
  const workout = db()
    .query.workouts.findFirst({
      where: { id },
      with: { sets: { columns: { endedAt: true }, orderBy: { planStep: 'desc' }, limit: 1 } },
    })
    .sync();
  if (!workout) return;
  saveWorkout(id, workout.sets[0]?.endedAt ?? workout.startedAt);
}

/** Whole tables, for the library kept in memory; a set without its attempts (`setDetails` reads those). */
export const workoutRows = () => db().query.workouts.findMany();
export const setRows = () =>
  db().query.sets.findMany({ columns: { attempts: false, metrics: false, counterVersion: false } });

/** One workout's row and its sets as `setRows` reads them, in the order written: what a set or Done changed. */
export const workoutRow = (id: string) => db().query.workouts.findFirst({ where: { id } });
export const setRowsOf = (workoutId: string) =>
  db()
    .select({
      id: sets.id,
      workoutId: sets.workoutId,
      planStep: sets.planStep,
      exercise: sets.exercise,
      goal: sets.goal,
      reps: sets.reps,
      noReps: sets.noReps,
      heldMs: sets.heldMs,
      startedAt: sets.startedAt,
      endedAt: sets.endedAt,
    })
    .from(sets)
    .where(eq(sets.workoutId, workoutId))
    .orderBy(sql`rowid`);

/**
 * Sets up close, oldest first, with what `setRows` leaves out: every attempt, and the zone their workout
 * was saved in. Read once, when a set's detail opens; an attempt list this app can't read comes back empty.
 */
export function setDetails(ids: readonly string[]) {
  return db()
    .select({
      id: sets.id,
      reps: sets.reps,
      noReps: sets.noReps,
      heldMs: sets.heldMs,
      startedAt: sets.startedAt,
      tzOffsetMin: workouts.tzOffsetMin,
      attempts: sets.attempts,
    })
    .from(sets)
    .innerJoin(workouts, eq(workouts.id, sets.workoutId))
    .where(inArray(sets.id, [...ids]))
    .orderBy(sets.startedAt)
    .all()
    .map((row) => ({ ...row, attempts: readAttempts(row.attempts) }));
}

/** The set's workout is done and on the server: nothing of it waits in the outbox, sent or parked. */
export const setIsSynced = (setId: string): boolean =>
  db()
    .select({ id: sets.id })
    .from(sets)
    .innerJoin(workouts, eq(workouts.id, sets.workoutId))
    .where(
      and(
        eq(sets.id, setId),
        eq(workouts.status, 'done'),
        notExists(
          db()
            .select()
            .from(outbox)
            .where(and(eq(outbox.entity, 'workout'), eq(outbox.entityId, workouts.id))),
        ),
      ),
    )
    .get() !== undefined;

/** Days a done workout keeps its videos. */
const RECORDING_DAYS = 30;

/**
 * Deletes old videos: a done workout's after 30 days, and one whose set isn't on this phone once its file is
 * that old (its account was replaced here, and off Pro no pull brings the set back). Traces are never swept:
 * a saved set's trace stays until the account is deleted.
 */
// shortcut: selects every old set each day and lists the videos folder; keep a pruned-up-to day if it slows.
export function deleteOldVideos(day: Day) {
  const old = db()
    .select({ id: sets.id })
    .from(sets)
    .innerJoin(workouts, eq(workouts.id, sets.workoutId))
    .where(and(eq(workouts.status, 'done'), lt(workouts.day, addDays(day, -RECORDING_DAYS))))
    .all();
  deleteVideos(old.map((row) => row.id));
  const ids = setIds();
  const before = Date.now() - RECORDING_DAYS * 24 * 60 * 60_000;
  removeVideos(
    listVideos()
      .filter(
        ({ setId, file }) => !ids.has(setId) && (file.info().modificationTime ?? before) < before,
      )
      .map(({ file }) => file),
  );
}

const setIds = () =>
  new Set(
    db()
      .select({ id: sets.id })
      .from(sets)
      .all()
      .map((row) => row.id),
  );

/** At startup only, before any session runs; open workouts' sets must keep their videos for Save. */
export function deleteOrphanVideos() {
  const ids = setIds();
  removeVideos(listVideos().flatMap(({ setId, file }) => (ids.has(setId) ? [] : [file])));
}
