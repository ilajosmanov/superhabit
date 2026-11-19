import * as Sentry from '@sentry/cloudflare';
import { and, eq, getTableName, gt, inArray, isNull, lt, notExists, sql } from 'drizzle-orm';
import type { SQLiteTable } from 'drizzle-orm/sqlite-core';

import { consentsInForce } from '../consents/store';
import type { Db } from '../db/db';
import {
  challenges,
  challengeVersions,
  changes,
  consents,
  deletions,
  leaderboardChoices,
  leagueWeeks,
  proUntil,
  runs,
  session,
  sets,
  streakEvents,
  traces,
  user,
  workouts,
} from '../db/schema';

/** You: your name and photo, as Google gave them, whether you are anonymous, and the consents in force. */
export async function me(db: Db, userId: string) {
  const [[you], consents] = await db.batch([
    db
      .select({ id: user.id, name: user.name, image: user.image, isAnonymous: user.isAnonymous })
      .from(user)
      .where(eq(user.id, userId)),
    consentsInForce(db, userId),
  ]);
  return { ...you, consents };
}

/** `deleteAccount`'s statements, for a batch that does more (the merge). */
const deletingAccount = (db: Db, userId: string) =>
  [
    // A second Delete at once finds the user gone and adds nothing.
    db.insert(deletions).values({ userId, requestedAt: Date.now() }).onConflictDoNothing(),
    db.delete(user).where(eq(user.id, userId)),
  ] as const;

/**
 * Deletes an account. The user row goes now, and its sessions and Google link with it, so every phone is
 * signed out and the same Google account comes back as a new user. The rest waits for `purgeDeleted`.
 */
export const deleteAccount = (db: Db, userId: string) => db.batch(deletingAccount(db, userId));

/** Moved as they are: ids are the phones' UUIDs, so they clash only when the same row synced to both. */
const MOVED = [challenges, challengeVersions, runs, workouts, sets];

/**
 * Moves an anonymous user's rows to the Google account it signs in to, and deletes it, in one D1 batch (all or
 * nothing). Every move is UPDATE OR IGNORE: a clash keeps the Google account's row, because refusing would
 * block that sign-in for good. A freeze or trace both have keeps Google's; every consent moves. The moved rows
 * get fresh entries at the end of the pull log, so the Google account's other phones pull them. Leagues are
 * untouched: anonymous users never join one. Anything else left under the anonymous id goes with its
 * deletion (`purgeDeleted`) and is reported. Safe to run twice: the second finds nothing.
 */
export async function mergeAccount(db: Db, anonId: string, googleId: string) {
  const ofAnon = sql`user_id = ${anonId}`;
  const now = Date.now();
  const move = (table: SQLiteTable) =>
    db.run(sql`update or ignore ${table} set user_id = ${googleId} where ${ofAnon}`);
  await db.batch([
    // The pull log, in the anonymous account's order: each row moves to the end of Google's.
    db.run(
      sql`delete from ${changes} where user_id = ${googleId} and (entity, entity_id) in (select entity, entity_id from ${changes} where ${ofAnon})`,
    ),
    db.run(
      sql`insert into ${changes} (user_id, entity, entity_id) select ${googleId}, entity, entity_id from ${changes} where ${ofAnon} order by seq`,
    ),
    db.delete(changes).where(eq(changes.userId, anonId)),
    ...MOVED.map(move),
    move(streakEvents),
    db.delete(streakEvents).where(eq(streakEvents.userId, anonId)),
    // Keyed by set alone in R2: Google's row of the same set finds the same file.
    move(traces),
    db.delete(traces).where(eq(traces.userId, anonId)),
    // Every grant moves, as proof. Of two in force of a kind, the newer policy's (versions are dates) stays
    // in force, Google's on a tie, and the other is stamped replaced, as a new policy replaces one.
    db.run(
      sql`update ${consents} set withdrawn_at = ${now} where user_id = ${googleId} and withdrawn_at is null and exists (select 1 from ${consents} as anon where anon.user_id = ${anonId} and anon.kind = ${consents}.kind and anon.withdrawn_at is null and anon.policy_version > ${consents}.policy_version)`,
    ),
    db.run(
      sql`update ${consents} set withdrawn_at = ${now} where ${ofAnon} and withdrawn_at is null and exists (select 1 from ${consents} as google where google.user_id = ${googleId} and google.kind = ${consents}.kind and google.withdrawn_at is null)`,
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
    // Counts only: the anonymous id is its deletion code.
    Sentry.captureMessage('merge left rows under the anonymous account', {
      level: 'warning',
      extra: left,
    });
  }
}

/**
 * Deletes the anonymous user whose id is `code` (the deletion code Profile shows someone who shared without
 * signing in); false when no anonymous user has it. A Google account's id deletes nothing.
 */
export async function deleteByCode(db: Db, code: string) {
  const [found] = await db
    .select({ id: user.id })
    .from(user)
    .where(and(eq(user.id, code), eq(user.isAnonymous, true)));
  if (!found) return false;
  await deleteAccount(db, found.id);
  return true;
}

/** Anonymous users deleted per Cron run, at most: each is one batch. */
const EXPIRED_PER_RUN = 50;
/** A session's life (`auth.ts`). */
const YEAR_MS = 365 * 24 * 60 * 60 * 1000;

/**
 * Deletes anonymous users whose sessions have all expired (a year away: the app renews its session daily),
 * up to `EXPIRED_PER_RUN`; the next run takes the rest. Only users over a year old: Better Auth writes a new
 * user's session just after the user.
 */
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

/** What a deleted account leaves: consents, synced rows, leagues. Traces have files too (`sweepTraces`). */
const LEFT = [
  consents,
  challenges,
  challengeVersions,
  runs,
  workouts,
  sets,
  streakEvents,
  changes,
  leagueWeeks,
  leaderboardChoices,
  proUntil,
];

/**
 * Deletes what deleted accounts left, all due at once, in one transaction. Every deletion each time: a sync
 * that raced its deletion is caught.
 */
export function purgeDeleted(db: Db) {
  const deleted = db.select({ userId: deletions.userId }).from(deletions);
  return db.batch([
    db.update(deletions).set({ purgedAt: Date.now() }).where(isNull(deletions.purgedAt)),
    ...LEFT.map((table) => db.delete(table).where(inArray(table.userId, deleted))),
  ]);
}
