import { AwsV4Signer } from 'aws4fetch';
import { and, asc, eq, exists, gte, inArray, lt, ne, notExists, type SQL, sql } from 'drizzle-orm';

import type { Db } from '../db/db';
import {
  changes,
  sets,
  user,
  videoBackups,
  videoKeepers,
  videoRemovals,
  videos,
} from '../db/schema';
import type { Bindings } from '../env';
import { isPro } from '../pro/pro';
import { logChange, videoId } from '../sync/store';

const DAY_MS = 86_400_000;
const LINK_SECONDS = 60 * 60;
export const GRACE_MS = 30 * DAY_MS;
export const MAX_VIDEO_BYTES = 300 * 1024 ** 2;
const CHECK_EVERY_MS = 20 * 60 * 60_000;
const CHECKS_PER_RUN = 50;
const KEYS_PER_DELETE = 1000;
const REMOVALS_PER_CRON = 5 * KEYS_PER_DELETE;

export type Take = { userId: string; setId: string; take: number };
export type Upload = Take & { type: 'mp4' | 'mov' };

const prefixOf = (userId: string) => `videos/${userId}/`;
const keyOf = ({ userId, setId, take, type }: Upload) =>
  `${prefixOf(userId)}${setId}-${take}.${type}`;
export const keptUnder = (userId: string) =>
  and(gte(videos.key, prefixOf(userId)), lt(videos.key, `videos/${userId}0`));

async function uploadUrl(env: Bindings, key: string, size: number) {
  const url = new URL(`${env.R2_ENDPOINT}/${env.VIDEOS_BUCKET_NAME}/${key}`);
  url.searchParams.set('X-Amz-Expires', String(LINK_SECONDS));
  const signer = new AwsV4Signer({
    url: url.toString(),
    method: 'PUT',
    headers: { 'content-length': String(size) },
    accessKeyId: env.R2_ACCESS_KEY_ID,
    secretAccessKey: env.R2_SECRET_ACCESS_KEY,
    service: 's3',
    region: 'auto',
    signQuery: true,
    allHeaders: true,
  });
  return (await signer.sign()).url.toString();
}

export async function uploadLink(db: Db, env: Bindings, take: Upload, size: number) {
  const [synced, [backup]] = await db.batch([
    db
      .select({ id: sets.id })
      .from(sets)
      .where(and(eq(sets.userId, take.userId), eq(sets.id, take.setId))),
    db
      .select({ backingUp: videoBackups.backingUp })
      .from(videoBackups)
      .where(eq(videoBackups.userId, take.userId)),
  ]);
  if (!backup?.backingUp) return 'backupOff';
  if (synced.length === 0) return 'notSynced';
  await db
    .insert(videoKeepers)
    .values({ userId: take.userId, checkedAt: Date.now() })
    .onConflictDoNothing();
  return { url: await uploadUrl(env, keyOf(take), size) };
}

const ofTake = ({ userId, setId, take }: Take) =>
  and(eq(videos.userId, userId), eq(videos.setId, setId), eq(videos.take, take));

const queueRemovals = (db: Db, rows: SQL | undefined) =>
  db.run(
    sql`insert or replace into ${videoRemovals} (key) select key from ${db.select({ key: videos.key }).from(videos).where(rows)}`,
  );
const queueUnkept = (db: Db, key: string) =>
  db.run(
    sql`insert or replace into ${videoRemovals} (key) select ${key} where not exists ${db.select().from(videos).where(eq(videos.key, key))}`,
  );
const inList = (seqs: number[]) =>
  sql`${videoRemovals.seq} in (select value from json_each(${JSON.stringify(seqs)}))`;

export async function keepVideo(db: Db, bucket: R2Bucket, take: Upload, pro: boolean) {
  const key = keyOf(take);
  const landed = await bucket.head(key);
  if (!landed) return 'missing';
  if (!pro || landed.size > MAX_VIDEO_BYTES) {
    await queueUnkept(db, key);
    return pro ? 'tooBig' : 'notPro';
  }
  const [, stored] = await db.batch([
    queueRemovals(db, and(ofTake(take), ne(videos.key, key))),
    db
      .insert(videos)
      .select(
        db
          .select({
            userId: videoBackups.userId,
            setId: sql<string>`${take.setId}`.as('set_id'),
            take: sql<number>`${take.take}`.as('take'),
            type: sql<Upload['type']>`${take.type}`.as('type'),
            key: sql<string>`${key}`.as('key'),
          })
          .from(videoBackups)
          .where(and(eq(videoBackups.userId, take.userId), eq(videoBackups.backingUp, true))),
      )
      .onConflictDoUpdate({
        target: [videos.userId, videos.setId, videos.take],
        set: { type: take.type, key },
      })
      .returning({ key: videos.key }),
    queueUnkept(db, key),
  ]);
  if (stored.length === 0) return 'backupOff';
  const now = Date.now();
  await db.batch([
    db
      .insert(videoKeepers)
      .values({ userId: take.userId, checkedAt: now })
      .onConflictDoUpdate({
        target: videoKeepers.userId,
        set: { checkedAt: now, proEndedAt: null },
      }),
    ...logChange(db, take.userId, 'video', `${take.setId}:${take.take}`),
  ]);
  return 'kept';
}

export async function findVideo(db: Db, bucket: R2Bucket, take: Take) {
  const [kept] = await db.select({ key: videos.key }).from(videos).where(ofTake(take));
  return kept ? bucket.head(kept.key) : null;
}

// shortcut: left unhandled: an upload that lands after the drop lists the account's folder, on a still-open one-hour
// link, and is never confirmed; an unconfirmed upload under a merged anonymous account's prefix; a take confirmed
// under a queued key between a drain's check and its R2 delete. Each leaves a file with no row or a row with no file;
// list the whole bucket against D1 in the sweep if that ever shows.
type Why = 'asked' | 'proEnded' | 'accountGone';

async function uploadedKeys(bucket: R2Bucket, userId: string) {
  const pages: string[][] = [];
  let cursor: string | undefined;
  do {
    const page = await bucket.list({ prefix: prefixOf(userId), cursor });
    pages.push(page.objects.map((object) => object.key));
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor);
  return pages;
}

export async function dropVideos(db: Db, bucket: R2Bucket, userId: string, why: Why) {
  const uploaded = await uploadedKeys(bucket, userId);
  const theirs = eq(videos.userId, userId);
  await db.batch([
    queueRemovals(db, theirs),
    ...(why === 'asked'
      ? [
          db
            .insert(videoBackups)
            .values({ userId, backingUp: false })
            .onConflictDoUpdate({ target: videoBackups.userId, set: { backingUp: false } }),
          ...logChange(db, userId, 'video_backup', 'mine'),
        ]
      : []),
    ...uploaded.map((keys) =>
      db.run(
        sql`insert or replace into ${videoRemovals} (key) select value from json_each(${JSON.stringify(keys)})`,
      ),
    ),
    ...(why === 'accountGone'
      ? []
      : [
          db
            .delete(changes)
            .where(
              and(
                eq(changes.userId, userId),
                eq(changes.entity, 'video'),
                inArray(changes.entityId, db.select({ id: videoId }).from(videos).where(theirs)),
              ),
            ),
          db.insert(changes).select(
            db
              .select({
                userId: videos.userId,
                entity: sql<'video'>`'video'`.as('entity'),
                entityId: videoId.as('entity_id'),
              })
              .from(videos)
              .where(theirs),
          ),
        ]),
    db.delete(videos).where(theirs),
    db.delete(videoKeepers).where(eq(videoKeepers.userId, userId)),
    ...(why === 'accountGone'
      ? [db.delete(videoBackups).where(eq(videoBackups.userId, userId))]
      : []),
  ]);
}

export async function removeQueued(db: Db, bucket: R2Bucket, most = KEYS_PER_DELETE) {
  const namedByRow = exists(db.select().from(videos).where(eq(videos.key, videoRemovals.key)));
  const queued = await db
    .select({ seq: videoRemovals.seq, key: videoRemovals.key, kept: namedByRow })
    .from(videoRemovals)
    .orderBy(asc(videoRemovals.seq))
    .limit(most);
  for (let i = 0; i < queued.length; i += KEYS_PER_DELETE) {
    const slice = queued.slice(i, i + KEYS_PER_DELETE);
    const kept = slice.filter((row) => row.kept).map((row) => row.seq);
    const files = slice.filter((row) => !row.kept);
    if (kept.length > 0) await db.delete(videoRemovals).where(and(inList(kept), namedByRow));
    if (files.length > 0) {
      await bucket.delete(files.map((row) => row.key));
      await db.delete(videoRemovals).where(inList(files.map((row) => row.seq)));
    }
  }
}

async function checkKeeper(env: Bindings, db: Db, bucket: R2Bucket, userId: string) {
  const pro = await isPro(env, db, userId).catch(async (error: unknown) => {
    await db
      .update(videoKeepers)
      .set({ checkedAt: Date.now() })
      .where(eq(videoKeepers.userId, userId));
    throw error;
  });
  const now = Date.now();
  const [keeper] = await db
    .update(videoKeepers)
    .set({
      checkedAt: now,
      proEndedAt: pro ? null : sql`coalesce(${videoKeepers.proEndedAt}, ${now})`,
    })
    .where(eq(videoKeepers.userId, userId))
    .returning({ proEndedAt: videoKeepers.proEndedAt });
  if (keeper?.proEndedAt != null && keeper.proEndedAt + GRACE_MS <= now) {
    await dropVideos(db, bucket, userId, 'proEnded');
  }
}

export async function sweepVideos(env: Bindings, db: Db) {
  const bucket = env.VIDEOS;
  const gone = (
    userId: typeof videos.userId | typeof videoKeepers.userId | typeof videoBackups.userId,
  ) => notExists(db.select().from(user).where(eq(user.id, userId)));
  const [left, leftKeepers, leftChoices, due] = await db.batch([
    db
      .selectDistinct({ userId: videos.userId })
      .from(videos)
      .where(gone(videos.userId))
      .limit(CHECKS_PER_RUN),
    db
      .select({ userId: videoKeepers.userId })
      .from(videoKeepers)
      .where(gone(videoKeepers.userId))
      .limit(CHECKS_PER_RUN),
    db
      .select({ userId: videoBackups.userId })
      .from(videoBackups)
      .where(gone(videoBackups.userId))
      .limit(CHECKS_PER_RUN),
    db
      .select({ userId: videoKeepers.userId })
      .from(videoKeepers)
      .where(lt(videoKeepers.checkedAt, Date.now() - CHECK_EVERY_MS))
      .orderBy(asc(videoKeepers.checkedAt))
      .limit(CHECKS_PER_RUN),
  ]);
  const failed: unknown[] = [];
  const deleted = [
    ...new Set([...left, ...leftKeepers, ...leftChoices].map((row) => row.userId)),
  ].slice(0, CHECKS_PER_RUN);
  const checks = due
    .filter(({ userId }) => !deleted.includes(userId))
    .slice(0, CHECKS_PER_RUN - deleted.length);
  for (const userId of deleted) {
    await dropVideos(db, bucket, userId, 'accountGone').catch((error: unknown) =>
      failed.push(error),
    );
  }
  for (const { userId } of checks) {
    await checkKeeper(env, db, bucket, userId).catch((error: unknown) => failed.push(error));
  }
  await removeQueued(db, bucket, REMOVALS_PER_CRON).catch((error: unknown) => failed.push(error));
  if (failed.length > 0) throw new AggregateError(failed, 'video keepers');
}
