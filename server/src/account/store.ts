import * as Sentry from '@sentry/cloudflare';
import {
  and,
  count,
  eq,
  exists,
  getTableName,
  gt,
  inArray,
  isNull,
  lt,
  notExists,
  or,
  sql,
} from 'drizzle-orm';
import type { SQLiteTable } from 'drizzle-orm/sqlite-core';

import { consentsInForce } from '../consents/store';
import type { Db } from '../db/db';
import {
  challenges,
  challengeVersions,
  changes,
  coachJobs,
  coachReviews,
  consents,
  deletions,
  proUntil,
  runs,
  session,
  sets,
  streakEvents,
  syncUsage,
  traces,
  user,
  videoBackups,
  videoKeepers,
  videos,
  workouts,
} from '../db/schema';
import { GRACE_MS, keptUnder } from '../videos/store';

export async function me(db: Db, userId: string) {
  const [[you], consents, [keeper], [cloud]] = await db.batch([
    db
      .select({ id: user.id, name: user.name, image: user.image, isAnonymous: user.isAnonymous })
      .from(user)
      .where(eq(user.id, userId)),
    consentsInForce(db, userId),
    db
      .select({ proEndedAt: videoKeepers.proEndedAt })
      .from(videoKeepers)
      .where(eq(videoKeepers.userId, userId)),
    db.select({ count: count() }).from(videos).where(eq(videos.userId, userId)),
  ]);
  const proEndedAt = keeper?.proEndedAt;
  return {
    ...you,
    consents,
    videosDeleteOn: proEndedAt == null ? null : proEndedAt + GRACE_MS,
    cloudVideos: cloud?.count ?? 0,
  };
}

const deletingAccount = (db: Db, userId: string) =>
  [
    db.insert(deletions).values({ userId, requestedAt: Date.now() }).onConflictDoNothing(),
    db
      .update(coachJobs)
      .set({ status: 'failed', finishedAt: Date.now() })
      .where(and(eq(coachJobs.userId, userId), eq(coachJobs.status, 'running'))),
    db.delete(user).where(eq(user.id, userId)),
  ] as const;

export const deleteAccount = (db: Db, userId: string) => db.batch(deletingAccount(db, userId));

const MOVED = [
  challenges,
  challengeVersions,
  runs,
  workouts,
  sets,
  videos,
  coachReviews,
  coachJobs,
];

export async function mergeAccount(db: Db, anonId: string, googleId: string) {
  const ofAnon = sql`user_id = ${anonId}`;
  const anonLives = sql`exists (select 1 from ${user} where id = ${anonId})`;
  const now = Date.now();
  const move = (table: SQLiteTable) =>
    db.run(
      sql`update or ignore ${table} set user_id = ${googleId} where ${ofAnon} and ${anonLives}`,
    );
  const dropLeft = (
    table:
      | typeof changes
      | typeof streakEvents
      | typeof traces
      | typeof videoKeepers
      | typeof videoBackups,
  ) => db.delete(table).where(and(eq(table.userId, anonId), anonLives));
  await db.batch([
    db.run(
      sql`delete from ${changes} where user_id = ${googleId} and ${anonLives} and (entity, entity_id) in (select entity, entity_id from ${changes} where ${ofAnon})`,
    ),
    db.run(
      sql`insert into ${changes} (user_id, entity, entity_id) select ${googleId}, entity, entity_id from ${changes} where ${ofAnon} and ${anonLives} order by seq`,
    ),
    dropLeft(changes),
    ...MOVED.map(move),
    move(streakEvents),
    dropLeft(streakEvents),
    move(traces),
    dropLeft(traces),
    move(videoKeepers),
    dropLeft(videoKeepers),
    db
      .update(videoKeepers)
      .set({ proEndedAt: null })
      .where(
        and(
          eq(videoKeepers.userId, googleId),
          anonLives,
          exists(
            db
              .select()
              .from(videos)
              .where(and(eq(videos.userId, googleId), keptUnder(anonId))),
          ),
        ),
      ),
    move(videoBackups),
    dropLeft(videoBackups),
    db.run(
      sql`update ${consents} set withdrawn_at = ${now} where user_id = ${googleId} and withdrawn_at is null and ${anonLives} and exists (select 1 from ${consents} as anon where anon.user_id = ${anonId} and anon.kind = ${consents}.kind and anon.withdrawn_at is null and anon.policy_version > ${consents}.policy_version)`,
    ),
    db.run(
      sql`update ${consents} set withdrawn_at = ${now} where ${ofAnon} and withdrawn_at is null and ${anonLives} and exists (select 1 from ${consents} as google where google.user_id = ${googleId} and google.kind = ${consents}.kind and google.withdrawn_at is null)`,
    ),
    move(consents),
    ...deletingAccount(db, anonId),
  ]);
  const left = await db.get<Record<string, number>>(
    sql`select ${sql.join(
      MOVED.map(
        (t) =>
          sql`(select count(*) from ${t} where ${ofAnon}) as ${sql.identifier(getTableName(t))}`,
      ),
      sql`, `,
    )}`,
  );
  if (Object.values(left ?? {}).some((n) => n > 0)) {
    Sentry.captureMessage('merge left rows under the anonymous account', {
      level: 'warning',
      extra: left,
    });
  }
}

export async function deleteByCode(db: Db, code: string) {
  const [found] = await db
    .select({ id: user.id })
    .from(user)
    .where(and(eq(user.id, code), eq(user.isAnonymous, true)));
  if (!found) return false;
  await deleteAccount(db, found.id);
  return true;
}

const EXPIRED_PER_RUN = 50;
const YEAR_MS = 365 * 24 * 60 * 60 * 1000;

export async function deleteExpiredAnonymous(db: Db, now: number) {
  const expired = await db
    .select({ id: user.id })
    .from(user)
    .where(
      and(
        eq(user.isAnonymous, true),
        lt(user.createdAt, new Date(now - YEAR_MS)),
        notExists(
          db
            .select()
            .from(session)
            .where(and(eq(session.userId, user.id), gt(session.expiresAt, new Date(now)))),
        ),
      ),
    )
    .limit(EXPIRED_PER_RUN);
  for (const { id } of expired) await deleteAccount(db, id);
}

const LEFT = [
  consents,
  challenges,
  challengeVersions,
  runs,
  workouts,
  sets,
  streakEvents,
  changes,
  coachReviews,
  coachJobs,
  proUntil,
  syncUsage,
] as const;
const PURGE_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;

export function purgeDeleted(db: Db) {
  const now = Date.now();
  const deleted = db
    .select({ userId: deletions.userId })
    .from(deletions)
    .where(or(isNull(deletions.purgedAt), gt(deletions.requestedAt, now - PURGE_WINDOW_MS)));
  const purge = (table: (typeof LEFT)[number]) =>
    db.delete(table).where(inArray(table.userId, deleted));
  const [first, ...rest] = LEFT;
  return db.batch([
    purge(first),
    ...rest.map(purge),
    db.update(deletions).set({ purgedAt: now }).where(isNull(deletions.purgedAt)),
  ]);
}
