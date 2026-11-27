import { and, eq, inArray, isNotNull, lt, notExists, sql } from 'drizzle-orm';
import Constants from 'expo-constants';
import type { File } from 'expo-file-system';

import { report } from '@/components/usage';
import { transact } from '@/storage/changes';
import { db, type Transaction } from '@/storage/database';
import { enqueue } from '@/storage/outbox';
import { outbox, sets, workouts } from '@/storage/schema';
import {
  deleteTraces,
  deleteVideos,
  finishedVideos,
  listVideos,
  removeVideos,
  roomToFilm,
} from '@/storage/set-files';
import { discardTraceWrites } from '@/workout/capture/recorder-file';
import { discardVideoWrites } from '@/workout/capture/camcorder';
import { addDays, today, type Day } from '@/lib/day';
import type { Effort } from '@/workout/effort';
import { readAttempts, type StepResult } from '@/workout/plan/results';
import { VIDEO_DAYS } from '@/workout/video-days';
import { warn } from '@/lib/log';

export type LogTarget = { runId: string | null; versionId: string | null };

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

export function logSet(workout: ReturnType<typeof workoutStart>, set: StepResult) {
  transact(
    (tx) => {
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
    },
    { workoutId: set.workoutId },
  );
}

export function saveWorkout(workoutId: string, endedAt = Date.now()) {
  const workout = transact(
    (tx) => {
      const saved = tx
        .update(workouts)
        .set({ status: 'done', endedAt })
        .where(and(eq(workouts.id, workoutId), eq(workouts.status, 'open')))
        .returning()
        .all();
      if (saved.length === 0) return;
      const done = tx.query.workouts
        .findFirst({ where: { id: workoutId }, with: { sets: true } })
        .sync();
      if (done) queueDone(tx, done);
      return done;
    },
    { workoutId },
  );
  if (workout)
    report({
      name: 'workout_finished',
      minutes: Math.round((lastSetEnd(workout) - workout.startedAt) / 60_000),
      sets: workout.sets.length,
    });
}

const lastSetEnd = (workout: { startedAt: number; sets: { endedAt: number }[] }) =>
  workout.sets.reduce((end, set) => Math.max(end, set.endedAt), workout.startedAt);

const queueDone = (tx: Transaction, workout: { id: string }) =>
  enqueue(tx, { entity: 'workout', entityId: workout.id, op: 'done', data: { workout } });

export function saveEffort(workoutId: string, effort: Effort) {
  try {
    return transact(
      (tx) => {
        const [saved] = tx
          .update(workouts)
          .set({ effort })
          .where(eq(workouts.id, workoutId))
          .returning({ status: workouts.status })
          .all();
        if (saved?.status === 'done')
          enqueue(tx, { entity: 'workout', entityId: workoutId, op: 'effort', data: { effort } });
        return saved !== undefined;
      },
      { workoutId },
    );
  } catch (error) {
    warn('workout', 'effort not saved', error);
    return false;
  }
}

export function queueAllWorkouts(tx: Transaction) {
  const saved = tx.query.workouts
    .findMany({ where: { status: 'done' }, with: { sets: true } })
    .sync();
  for (const workout of saved) queueDone(tx, workout);
}

export function discardWorkout(workoutId: string, unwritten: readonly StepResult[] = []) {
  const workout = db().select().from(workouts).where(eq(workouts.id, workoutId)).get();
  if (workout?.status === 'done') return;
  const rows = db().select({ id: sets.id }).from(sets).where(eq(sets.workoutId, workoutId)).all();
  transact(
    (tx) =>
      tx
        .delete(workouts)
        .where(and(eq(workouts.id, workoutId), eq(workouts.status, 'open')))
        .run(),
    { workoutId },
  );
  const ids = [...rows, ...unwritten].map((set) => set.id);
  discardTraceWrites(ids);
  for (const id of ids) {
    try {
      deleteTraces([id]);
    } catch (error) {
      warn('log', 'could not delete discarded traces', error);
    }
  }
  try {
    discardVideoWrites(ids);
    deleteVideos(ids);
  } catch (error) {
    warn('log', 'could not delete discarded videos', error);
  }
}

export const openWorkout = () =>
  db().query.workouts.findFirst({ where: { status: 'open' }, columns: { id: true } });

export const findOpenWorkout = () => openWorkout().sync() ?? null;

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

export const workoutRows = () => db().query.workouts.findMany();
export const setRows = () =>
  db().query.sets.findMany({ columns: { attempts: false, metrics: false, counterVersion: false } });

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

// shortcut: selects every old set each day and after each pull, and lists the videos folder; keep a
// pruned-up-to day if it slows.
export function deleteOldVideos(
  day: Day,
  keeps: (setId: string, take: number, file: File, refused: boolean) => boolean,
) {
  const old = new Map(
    db()
      .select({ id: sets.id, refused: outbox.id })
      .from(sets)
      .innerJoin(workouts, eq(workouts.id, sets.workoutId))
      .leftJoin(
        outbox,
        and(
          eq(outbox.entity, 'workout'),
          eq(outbox.entityId, workouts.id),
          isNotNull(outbox.lastError),
        ),
      )
      .where(and(eq(workouts.status, 'done'), lt(workouts.day, addDays(day, -VIDEO_DAYS))))
      .all()
      .map((row) => [row.id, row.refused !== null]),
  );
  const ids = setIds();
  const before = Date.now() - VIDEO_DAYS * 24 * 60 * 60_000;
  removeVideos(
    listVideos()
      .filter(
        ({ setId, take, file }) =>
          (old.has(setId) && !keeps(setId, take, file, old.get(setId) === true)) ||
          (!ids.has(setId) && (file.info().modificationTime ?? before) < before),
      )
      .map(({ file }) => file),
  );
}

export function freeUpSpace(backedUp: (setId: string, take: number) => boolean) {
  if (roomToFilm()) return;
  const copies = finishedVideos()
    .filter(({ setId, take }) => backedUp(setId, take))
    .map(({ file }) => ({ file, at: file.info().modificationTime ?? 0 }))
    .sort((a, b) => a.at - b.at);
  removeVideos(
    copies.map(({ file }) => file),
    roomToFilm,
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

export function deleteOrphanVideos() {
  const ids = setIds();
  removeVideos(listVideos().flatMap(({ setId, file }) => (ids.has(setId) ? [] : [file])));
}
