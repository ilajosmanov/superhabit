import * as Sentry from '@sentry/cloudflare';
import {
  and,
  count,
  eq,
  exists,
  getTableName,
  gt,
  isNull,
  lt,
  notExists,
  or,
  sql,
  type SQL,
} from 'drizzle-orm';
import type { SQLiteColumn, SQLiteTable } from 'drizzle-orm/sqlite-core';

import type { Day } from '@/lib/day';

import { awaitingVerdict, leaveAll } from '../arenas/store';
import { consentsInForce } from '../consents/store';
import { inList, type Db } from '../db/db';
import {
  arenaPeople,
  arenas,
  challenges,
  challengeVersions,
  changes,
  consents,
  deletions,
  nicknames,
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

export async function deleteAccount(db: Db, userId: string, today: Day) {
  const [asked] = await db
    .insert(deletions)
    .values({ userId, requestedAt: Date.now(), leavesOn: today })
    .onConflictDoUpdate({
      target: deletions.userId,
      set: { leavesOn: sql`coalesce(${deletions.leavesOn}, excluded.leaves_on)` },
    })
    .returning({ leavesOn: deletions.leavesOn });
  await leaveAll(db, userId, asked?.leavesOn ?? today, Date.now());
  await db.delete(user).where(eq(user.id, userId));
}

const MOVED = [challenges, challengeVersions, runs, workouts, sets, videos];

export async function mergeAccount(db: Db, anonId: string, googleId: string) {
  const ofAnon = sql`user_id = ${anonId}`;
  const anonLives = sql`exists (select 1 from ${user} where id = ${anonId})`;
  const now = Date.now();
  const anonLasted = sql`(anon.out_day is null or (${arenaPeople.outDay} is not null and anon.out_day > ${arenaPeople.outDay}))`;
  const move = (table: SQLiteTable) =>
    db.run(
      sql`update or ignore ${table} set user_id = ${googleId} where ${ofAnon} and ${anonLives}`,
    );
  const arenaChallenges = sql`select challenge_id from ${runs} where user_id = ${googleId} and group_challenge_id is not null`;
  const dropArenaCopy = (table: SQLiteTable, ofArena: SQL) =>
    db.run(
      sql`delete from ${table} where ${ofAnon} and ${anonLives} and ${ofArena} and id in (select id from ${table} where user_id = ${googleId})`,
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
    dropArenaCopy(runs, sql`group_challenge_id is not null`),
    dropArenaCopy(challenges, sql`id in (${arenaChallenges})`),
    dropArenaCopy(challengeVersions, sql`challenge_id in (${arenaChallenges})`),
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
    db.run(
      sql`update ${arenaPeople} set stake = ${arenaPeople.stake} + anon.stake, payout = ${arenaPeople.payout} + anon.payout, out_day = iif(${anonLasted}, anon.out_day, ${arenaPeople.outDay}), out_on = iif(${anonLasted}, anon.out_on, ${arenaPeople.outOn}), left_at = iif(${anonLasted}, anon.left_at, ${arenaPeople.leftAt}) from ${arenaPeople} anon where anon.arena_id = ${arenaPeople.arenaId} and anon.user_id = ${anonId} and ${arenaPeople.userId} = ${googleId} and ${anonLives}`,
    ),
    db.run(
      sql`delete from ${arenaPeople} where ${ofAnon} and ${anonLives} and arena_id in (select arena_id from ${arenaPeople} where user_id = ${googleId})`,
    ),
    move(arenaPeople),
    db.run(
      sql`update ${arenas} set owner_id = ${googleId} where owner_id = ${anonId} and ${anonLives}`,
    ),
    db.run(
      sql`update ${nicknames} set user_id = ${googleId} where ${ofAnon} and ${anonLives} and not exists (select 1 from ${nicknames} where user_id = ${googleId})`,
    ),
    db.run(
      sql`update ${nicknames} set user_id = 'deleted:' || key where ${ofAnon} and ${anonLives}`,
    ),
    db.insert(deletions).values({ userId: anonId, requestedAt: now }).onConflictDoNothing(),
    db.delete(user).where(eq(user.id, anonId)),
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

export async function deleteByCode(db: Db, code: string, today: Day) {
  const [found] = await db
    .select({ id: user.id })
    .from(user)
    .where(and(eq(user.id, code), eq(user.isAnonymous, true)));
  if (!found) return false;
  await deleteAccount(db, found.id, today);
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
  const today = new Date(now).toISOString().slice(0, 10);
  for (const { id } of expired) await deleteAccount(db, id, today);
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
  proUntil,
  syncUsage,
] as const;
const PURGE_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;

export async function purgeDeleted(db: Db) {
  const now = Date.now();
  const gone = and(
    or(isNull(deletions.purgedAt), gt(deletions.requestedAt, now - PURGE_WINDOW_MS)),
    notExists(db.select().from(user).where(eq(user.id, deletions.userId))),
  );
  const asked = await db.select({ userId: deletions.userId }).from(deletions).where(gone);
  const askedIds = asked.map((d) => d.userId);
  const waiting = new Set(await awaitingVerdict(db, askedIds, now));
  const ids = askedIds.filter((id) => !waiting.has(id));
  if (ids.length === 0) return;
  const deleted = (column: SQLiteColumn) => inList(column, ids);
  const purge = (table: (typeof LEFT)[number]) => db.delete(table).where(deleted(table.userId));
  const tombstone = (column: SQLiteColumn) =>
    sql`coalesce((select 'deleted:' || key from ${nicknames} where ${nicknames.userId} = ${column}), 'deleted:' || lower(hex(randomblob(8))))`;
  const [first, ...rest] = LEFT;
  await db.batch([
    db
      .update(arenaPeople)
      .set({ userId: tombstone(arenaPeople.userId) })
      .where(deleted(arenaPeople.userId)),
    db
      .update(arenas)
      .set({ ownerId: tombstone(arenas.ownerId) })
      .where(deleted(arenas.ownerId)),
    db
      .update(nicknames)
      .set({ userId: sql`'deleted:' || ${nicknames.key}` })
      .where(deleted(nicknames.userId)),
    purge(first),
    ...rest.map(purge),
    db
      .update(deletions)
      .set({ purgedAt: now })
      .where(and(isNull(deletions.purgedAt), deleted(deletions.userId))),
  ]);
}
