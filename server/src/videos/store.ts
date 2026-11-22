import { AwsV4Signer } from 'aws4fetch';
import { and, asc, eq, gte, inArray, lt, ne, notExists, sql } from 'drizzle-orm';

import type { Db } from '../db/db';
import { sets, user, videoBackups, videoKeepers, videos } from '../db/schema';
import type { Bindings } from '../env';
import { isPro } from '../pro/pro';
import { logChange, videoId } from '../sync/store';

const DAY_MS = 86_400_000;
const LINK_SECONDS = 60 * 60;
export const GRACE_MS = 30 * DAY_MS;
export const MAX_VIDEO_BYTES = 300 * 1024 ** 2;
const CHECK_EVERY_MS = 20 * 60 * 60_000;
const CHECKS_PER_RUN = 50;
const CHUNK = 30;
const KEYS_PER_DELETE = 1000;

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

export async function keepVideo(db: Db, bucket: R2Bucket, take: Upload, pro: boolean) {
  const key = keyOf(take);
  const landed = await bucket.head(key);
  if (!landed) return 'missing';
  const before = db.select({ key: videos.key }).from(videos).where(ofTake(take));
  if (!pro || landed.size > MAX_VIDEO_BYTES) {
    const [old] = await before;
    if (old?.key !== key) await bucket.delete(key);
    return pro ? 'tooBig' : 'notPro';
  }
  const [[old], stored] = await db.batch([
    before,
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
  ]);
  if (stored.length === 0) {
    if (old?.key !== key) await bucket.delete(key);
    return 'backupOff';
  }
  if (old && old.key !== key) await bucket.delete(old.key);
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

// shortcut: left unhandled: an upload that lands after the delete on a still-open one-hour link and is never
// confirmed; an unconfirmed upload under a merged anonymous account's prefix; a retry after a failed R2 delete,
// which finds only files under the account's own prefix; another phone turning backup on and confirming a new take
// while a delete runs; a merge that moves rows while a sweep of the anonymous account is mid-way. Each can leave a
// file in R2 with no row, or a row with no file; list the whole bucket against D1 in the sweep if that ever shows.
type Why = 'asked' | 'proEnded' | 'accountGone';

async function uploadedKeys(bucket: R2Bucket, userId: string) {
  const keys: string[] = [];
  let cursor: string | undefined;
  do {
    const page = await bucket.list({ prefix: prefixOf(userId), cursor });
    keys.push(...page.objects.map((object) => object.key));
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor);
  return keys;
}

export async function dropVideos(db: Db, bucket: R2Bucket, userId: string, why: Why) {
  if (why === 'asked') {
    await db.batch([
      db
        .insert(videoBackups)
        .values({ userId, backingUp: false })
        .onConflictDoUpdate({ target: videoBackups.userId, set: { backingUp: false } }),
      ...logChange(db, userId, 'video_backup', 'mine'),
    ]);
  }
  const [kept, moved] = await db.batch([
    db
      .select({ setId: videos.setId, take: videos.take, key: videos.key })
      .from(videos)
      .where(eq(videos.userId, userId)),
    db
      .select({ key: videos.key })
      .from(videos)
      .where(and(ne(videos.userId, userId), keptUnder(userId))),
  ]);
  const othersKeep = new Set(moved.map((row) => row.key));
  const uploaded = (await uploadedKeys(bucket, userId)).filter((key) => !othersKeep.has(key));
  const keys = [...new Set([...kept.map((row) => row.key), ...uploaded])];
  for (let i = 0; i < kept.length; i += CHUNK) {
    const ids = kept.slice(i, i + CHUNK).map((row) => `${row.setId}:${row.take}`);
    await db.batch([
      db.delete(videos).where(and(eq(videos.userId, userId), inArray(videoId, ids))),
      ...(why === 'accountGone' ? [] : ids.flatMap((id) => logChange(db, userId, 'video', id))),
    ]);
  }
  for (let i = 0; i < keys.length; i += KEYS_PER_DELETE) {
    await bucket.delete(keys.slice(i, i + KEYS_PER_DELETE));
  }
  await db.batch([
    db.delete(videoKeepers).where(eq(videoKeepers.userId, userId)),
    ...(why === 'accountGone'
      ? [db.delete(videoBackups).where(eq(videoBackups.userId, userId))]
      : []),
  ]);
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
  if (failed.length > 0) throw new AggregateError(failed, 'video keepers');
}
