import * as Sentry from '@sentry/cloudflare';
import { and, asc, eq, exists, gt, gte, inArray, isNull, or, sql } from 'drizzle-orm';
import type { BatchItem } from 'drizzle-orm/batch';

import { addDays, type Day } from '@/lib/day';

import type { Db } from '../db/db';
import {
  challengeVersions,
  challenges,
  changes,
  runs,
  sets,
  streakEvents,
  syncUsage,
  videoBackups,
  videos,
  workouts,
} from '../db/schema';
import type { Change } from './changes';

type Entity = (typeof changes.$inferInsert)['entity'];

export const logChange = (db: Db, userId: string, entity: Entity, entityId: string) =>
  [
    db
      .delete(changes)
      .where(
        and(eq(changes.userId, userId), eq(changes.entity, entity), eq(changes.entityId, entityId)),
      ),
    db.insert(changes).values({ userId, entity, entityId }),
  ] as const;

const minutesAhead = (zone: string, at: number) => {
  const name = new Intl.DateTimeFormat('en-US', { timeZone: zone, timeZoneName: 'longOffset' })
    .formatToParts(at)
    .find((part) => part.type === 'timeZoneName')?.value;
  const [, sign = '+', hours = '0', minutes = '0'] =
    /^GMT([+-])(\d\d):(\d\d)$/.exec(name ?? '') ?? [];
  return (sign === '-' ? -1 : 1) * (Number(hours) * 60 + Number(minutes));
};

export function proofUntil(day: Day, zone: string, tzOffsetMin: number) {
  const noon = Date.parse(`${addDays(day, 1)}T12:00:00Z`);
  try {
    return noon - minutesAhead(zone, noon - tzOffsetMin * 60_000) * 60_000;
  } catch {
    Sentry.captureMessage('a workout came with a time zone the server cannot read', {
      level: 'warning',
      extra: { zone },
    });
    return noon - tzOffsetMin * 60_000;
  }
}

const DAILY_BUDGET = 10 * 1024 * 1024;
const today = () => new Date().toISOString().slice(0, 10);

export const accountsAtBudget = async (db: Db) =>
  db.$count(syncUsage, and(eq(syncUsage.day, today()), gte(syncUsage.bytes, DAILY_BUDGET)));

// shortcut: trusts the phone to make a fresh uuid per row and never change a sent one; a client that reuses ids
// can only muddle its own account's rows. Check stored ownership per row if a shared (group) table ever relies on it.
export async function applyChanges(db: Db, userId: string, list: Change[]) {
  const day = today();
  const bytes = list.reduce((sum, c) => sum + JSON.stringify(c).length, 0);
  // shortcut: the budget is read before the write, not with it, so each send that passes may take the account
  // past it by one request (1 MB), parallel sends included. Check and add in one statement if overshoot matters.
  const [used] = await db
    .select({ bytes: syncUsage.bytes })
    .from(syncUsage)
    .where(and(eq(syncUsage.userId, userId), eq(syncUsage.day, day)));
  if ((used?.bytes ?? 0) >= DAILY_BUDGET) return false;
  const receivedAt = Date.now();
  const logged = (entity: Entity, entityId: string) => logChange(db, userId, entity, entityId);
  const keepVersion = (version: Extract<Change, { op: 'edit' }>['payload']['version']) => [
    db
      .insert(challengeVersions)
      .values({ ...version, userId, receivedAt })
      .onConflictDoNothing(),
    ...logged('challenge_version', version.id),
  ];
  const yours = <T extends typeof challenges | typeof runs | typeof workouts>(
    table: T,
    id: string,
  ) => and(eq(table.userId, userId), eq(table.id, id));

  const statements: BatchItem<'sqlite'>[] = list.flatMap((c): BatchItem<'sqlite'>[] => {
    switch (c.op) {
      case 'create':
        return [
          db
            .insert(challenges)
            .values({
              userId,
              id: c.entityId,
              visibility: c.payload.visibility,
              currentVersionId: c.payload.currentVersionId,
              origin: c.payload.origin,
              receivedAt,
            })
            .onConflictDoNothing(),
          ...keepVersion(c.payload.version),
          ...logged('challenge', c.entityId),
        ];
      case 'edit':
        return [
          ...keepVersion(c.payload.version),
          db
            .update(challenges)
            .set({ currentVersionId: c.payload.version.id })
            .where(
              and(
                yours(challenges, c.entityId),
                isNull(challenges.retiredAt),
                exists(
                  db
                    .select()
                    .from(challengeVersions)
                    .where(
                      and(
                        eq(challengeVersions.userId, userId),
                        eq(challengeVersions.id, c.payload.version.id),
                        eq(challengeVersions.challengeId, c.entityId),
                        eq(challengeVersions.receivedAt, receivedAt),
                      ),
                    ),
                ),
              ),
            ),
          ...logged('challenge', c.entityId),
        ];
      case 'archive':
        return [
          db
            .update(challenges)
            .set(c.payload)
            .where(and(yours(challenges, c.entityId), isNull(challenges.retiredAt))),
          ...logged('challenge', c.entityId),
        ];
      case 'join':
        return [
          db
            .insert(runs)
            .values({ ...c.payload, userId, receivedAt })
            .onConflictDoNothing(),
          ...logged('run', c.entityId),
        ];
      case 'leave':
        return [
          db
            .update(runs)
            .set(c.payload)
            .where(and(yours(runs, c.entityId), isNull(runs.endedOn))),
          ...logged('run', c.entityId),
        ];
      case 'done': {
        const { sets: rows, ...workout } = c.payload.workout;
        return [
          db
            .insert(workouts)
            .values({
              ...workout,
              userId,
              receivedAt,
              proofUntil: proofUntil(workout.day, workout.tz, workout.tzOffsetMin),
            })
            .onConflictDoUpdate({
              target: [workouts.userId, workouts.id],
              set: { effort: sql`coalesce(excluded.effort, ${workouts.effort})` },
            }),
          ...rows.map((set) =>
            db
              .insert(sets)
              .values({ ...set, userId, receivedAt })
              .onConflictDoNothing(),
          ),
          ...logged('workout', c.entityId),
        ];
      }
      case 'effort':
        return [
          db.update(workouts).set(c.payload).where(yours(workouts, c.entityId)),
          ...logged('workout', c.entityId),
        ];
      case 'add':
        return [
          db
            .insert(streakEvents)
            .values({ ...c.payload.event, userId, receivedAt })
            .onConflictDoNothing(),
          ...logged('streak_event', c.entityId),
        ];
      case 'set':
        return [
          db
            .insert(videoBackups)
            .values({ userId, backingUp: c.payload.on })
            .onConflictDoUpdate({
              target: videoBackups.userId,
              set: { backingUp: c.payload.on },
            }),
          ...logged('video_backup', 'mine'),
        ];
    }
  });
  const [first, ...rest] = statements;
  if (first) {
    await db.batch([
      first,
      ...rest,
      db
        .insert(syncUsage)
        .values({ userId, day, bytes })
        .onConflictDoUpdate({
          target: syncUsage.userId,
          set: {
            day,
            bytes: sql`case when ${syncUsage.day} = ${day} then ${syncUsage.bytes} + ${bytes} else ${bytes} end`,
          },
        }),
    ]);
  }
  return true;
}

const SERVER_ONLY = new Set(['userId', 'receivedAt', 'proofUntil']);
const kept = (row: object) =>
  Object.fromEntries(Object.entries(row).filter(([key]) => !SERVER_ONLY.has(key)));

export const videoId = sql<string>`${videos.setId} || ':' || ${videos.take}`;

export const trainedSet = or(gt(sets.reps, 0), gt(sets.heldMs, 0));

export const PULL_PAGE = 50;

export async function changesAfter(db: Db, userId: string, after: number) {
  const log = await db
    .select()
    .from(changes)
    .where(and(eq(changes.userId, userId), gt(changes.seq, after)))
    .orderBy(asc(changes.seq))
    .limit(PULL_PAGE);
  const ids = (entity: Entity) => log.filter((e) => e.entity === entity).map((e) => e.entityId);
  const workoutIds = ids('workout');
  const [
    challengeRows,
    versionRows,
    runRows,
    workoutRows,
    setRows,
    eventRows,
    videoRows,
    backupRows,
  ] = await db.batch([
    db
      .select()
      .from(challenges)
      .where(and(eq(challenges.userId, userId), inArray(challenges.id, ids('challenge')))),
    db
      .select()
      .from(challengeVersions)
      .where(
        and(
          eq(challengeVersions.userId, userId),
          inArray(challengeVersions.id, ids('challenge_version')),
        ),
      ),
    db
      .select()
      .from(runs)
      .where(and(eq(runs.userId, userId), inArray(runs.id, ids('run')))),
    db
      .select()
      .from(workouts)
      .where(and(eq(workouts.userId, userId), inArray(workouts.id, workoutIds))),
    db
      .select()
      .from(sets)
      .where(and(eq(sets.userId, userId), inArray(sets.workoutId, workoutIds))),
    db
      .select()
      .from(streakEvents)
      .where(and(eq(streakEvents.userId, userId), inArray(streakEvents.id, ids('streak_event')))),
    db
      .select({ setId: videos.setId, take: videos.take, type: videos.type })
      .from(videos)
      .where(and(eq(videos.userId, userId), inArray(videoId, ids('video')))),
    db
      .select({ backingUp: videoBackups.backingUp })
      .from(videoBackups)
      .where(eq(videoBackups.userId, userId)),
  ]);
  const stored = new Map<string, object>([
    ...challengeRows.map(
      (row) => [`challenge:${row.id}`, { ...kept(row), owner: row.userId }] as const,
    ),
    ...versionRows.map((row) => [`challenge_version:${row.id}`, kept(row)] as const),
    ...runRows.map((row) => [`run:${row.id}`, kept(row)] as const),
    ...workoutRows.map(
      (row) =>
        [
          `workout:${row.id}`,
          {
            ...kept(row),
            status: 'done',
            sets: setRows.filter((set) => set.workoutId === row.id).map(kept),
          },
        ] as const,
    ),
    ...eventRows.map((row) => [`streak_event:${row.id}`, kept(row)] as const),
    ...videoRows.map((row) => {
      const id = `${row.setId}:${row.take}`;
      return [`video:${id}`, { id, ...row }] as const;
    }),
    ...backupRows.map((row) => [`video_backup:mine`, { id: 'mine', on: row.backingUp }] as const),
  ]);
  return {
    rows: log.flatMap(({ entity, entityId }) => {
      const row = stored.get(`${entity}:${entityId}`);
      if (row) return [{ entity, row }];
      return entity === 'video' ? [{ entity, row: { id: entityId, gone: true } }] : [];
    }),
    cursor: log.at(-1)?.seq ?? after,
    more: log.length === PULL_PAGE,
  };
}
