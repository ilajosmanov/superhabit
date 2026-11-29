import { AwsV4Signer } from 'aws4fetch';
import {
  and,
  asc,
  desc,
  eq,
  exists,
  gte,
  inArray,
  lt,
  ne,
  notExists,
  or,
  type SQL,
  sql,
} from 'drizzle-orm';

import type { Db } from '../db/db';
import {
  changes,
  sets,
  user,
  videoBackups,
  videoKeepers,
  videoRemovals,
  videos,
  videoUploads,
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
export const keptUnder = (userId: string) =>
  and(gte(videos.key, prefixOf(userId)), lt(videos.key, `videos/${userId}0`));

async function uploadUrl(env: Bindings, key: string, size: number, now: number) {
  const url = new URL(`${env.R2_ENDPOINT}/${env.VIDEOS_BUCKET_NAME}/${key}`);
  url.searchParams.set('X-Amz-Expires', String(LINK_SECONDS));
  const signer = new AwsV4Signer({
    url: url.toString(),
    method: 'PUT',
    headers: { 'content-length': String(size) },
    accessKeyId: env.R2_ACCESS_KEY_ID,
    secretAccessKey: env.R2_SECRET_ACCESS_KEY,
    datetime: new Date(now).toISOString().replace(/[:-]|\.\d{3}/g, ''),
    service: 's3',
    region: 'auto',
    signQuery: true,
    allHeaders: true,
  });
  return (await signer.sign()).url.toString();
}

const backupOn = (db: Db, userId: string) =>
  db
    .select({ userId: videoBackups.userId })
    .from(videoBackups)
    .where(and(eq(videoBackups.userId, userId), eq(videoBackups.backingUp, true)));

const uploadsOf = ({ userId, setId, take, type }: Upload) =>
  and(
    eq(videoUploads.userId, userId),
    eq(videoUploads.setId, setId),
    eq(videoUploads.take, take),
    eq(videoUploads.type, type),
  );

export async function uploadLink(db: Db, env: Bindings, take: Upload, size: number) {
  const now = Date.now();
  const key = `${prefixOf(take.userId)}${crypto.randomUUID()}.${take.type}`;
  const expiresAt = now + LINK_SECONDS * 1000;
  const backingUp = backupOn(db, take.userId);
  const syncedSet = db
    .select({ id: sets.id })
    .from(sets)
    .where(and(eq(sets.userId, take.userId), eq(sets.id, take.setId)));
  const mayUpload = and(
    exists(backingUp),
    exists(syncedSet),
    exists(db.select().from(user).where(eq(user.id, take.userId))),
  );
  const pending = and(uploadsOf(take), eq(videoUploads.pending, true));
  const [backup, , [upload]] = await db.batch([
    backingUp,
    db.run(sql`insert into ${videoUploads} (key, user_id, set_id, take, type, pending, expires_at)
      select ${key}, ${take.userId}, ${take.setId}, ${take.take}, ${take.type}, 1, ${expiresAt}
      where ${mayUpload} and not exists ${db.select().from(videoUploads).where(pending)}`),
    db
      .update(videoUploads)
      .set({ expiresAt: sql`max(${videoUploads.expiresAt}, ${expiresAt})` })
      .where(and(pending, mayUpload))
      .returning({ key: videoUploads.key }),
    db
      .insert(videoKeepers)
      .select(
        db
          .select({
            userId: sql<string>`${take.userId}`.as('user_id'),
            checkedAt: sql<number>`${now}`.as('checked_at'),
          })
          .from(videoUploads)
          .where(and(pending, mayUpload)),
      )
      .onConflictDoNothing(),
  ]);
  if (backup.length === 0) return 'backupOff';
  if (!upload) return 'notSynced';
  return { url: await uploadUrl(env, upload.key, size, now) };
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

const queueUploads = (db: Db, rows: SQL | undefined) =>
  db.run(
    sql`insert or replace into ${videoRemovals} (key) select key from ${db.select({ key: videoUploads.key }).from(videoUploads).where(rows)}`,
  );

const settleUpload = (db: Db, key: string) =>
  db.update(videoUploads).set({ pending: false }).where(eq(videoUploads.key, key));

export async function keepVideo(db: Db, bucket: R2Bucket, take: Upload, pro: boolean) {
  const keptTake = and(ofTake(take), eq(videos.type, take.type));
  const backingUp = backupOn(db, take.userId);
  const [[upload], [kept]] = await db.batch([
    db
      .select({ key: videoUploads.key, pending: videoUploads.pending })
      .from(videoUploads)
      .where(uploadsOf(take))
      .orderBy(desc(videoUploads.pending), desc(videoUploads.expiresAt))
      .limit(1),
    db.select({ key: videos.key }).from(videos).where(keptTake),
  ]);
  const key = upload?.pending ? upload.key : kept?.key;
  if (!key) {
    const [backup] = await db.batch([backingUp, ...(upload ? [queueUnkept(db, upload.key)] : [])]);
    return backup.length === 0 ? 'backupOff' : 'newLink';
  }
  const landed = await bucket.head(key);
  if (!landed) return 'missing';
  if (!pro || landed.size > MAX_VIDEO_BYTES) {
    await db.batch([settleUpload(db, key), queueUnkept(db, key)]);
    return pro ? 'tooBig' : 'notPro';
  }
  const available = or(
    exists(
      db
        .select()
        .from(videoUploads)
        .where(and(eq(videoUploads.key, key), eq(videoUploads.pending, true))),
    ),
    exists(
      db
        .select()
        .from(videos)
        .where(and(keptTake, eq(videos.key, key))),
    ),
  );
  const toKeep = db
    .select({
      userId: videoBackups.userId,
      setId: sql<string>`${take.setId}`.as('set_id'),
      take: sql<number>`${take.take}`.as('take'),
      type: sql<Upload['type']>`${take.type}`.as('type'),
      key: sql<string>`${key}`.as('key'),
    })
    .from(videoBackups)
    .where(
      and(
        eq(videoBackups.userId, take.userId),
        eq(videoBackups.backingUp, true),
        exists(db.select().from(user).where(eq(user.id, take.userId))),
        available,
      ),
    );
  const now = Date.now();
  const keptKey = and(keptTake, eq(videos.key, key));
  const [, stored, , , backupAtCommit] = await db.batch([
    queueRemovals(db, and(ofTake(take), ne(videos.key, key), exists(toKeep))),
    db
      .insert(videos)
      .select(toKeep)
      .onConflictDoUpdate({
        target: [videos.userId, videos.setId, videos.take],
        set: { type: take.type, key },
      })
      .returning({ key: videos.key }),
    settleUpload(db, key),
    queueUnkept(db, key),
    backingUp,
    db
      .insert(videoKeepers)
      .select(
        db
          .select({ userId: videos.userId, checkedAt: sql<number>`${now}`.as('checked_at') })
          .from(videos)
          .where(keptKey),
      )
      .onConflictDoUpdate({
        target: videoKeepers.userId,
        set: { checkedAt: now, proEndedAt: null },
      }),
    db.run(sql`insert or replace into ${changes} (user_id, entity, entity_id)
      select ${videos.userId}, 'video', ${videoId} from ${videos} where ${keptKey}`),
  ]);
  if (stored.length === 0) return backupAtCommit.length ? 'newLink' : 'backupOff';
  return 'kept';
}

export async function findVideo(db: Db, bucket: R2Bucket, take: Take) {
  const [kept] = await db.select({ key: videos.key }).from(videos).where(ofTake(take));
  return kept ? bucket.head(kept.key) : null;
}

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
  const pending = and(eq(videoUploads.userId, userId), eq(videoUploads.pending, true));
  await db.batch([
    queueRemovals(db, theirs),
    queueUploads(db, pending),
    db.update(videoUploads).set({ pending: false }).where(pending),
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

async function retireExpiredUploads(db: Db) {
  const expired = inArray(
    videoUploads.key,
    db
      .select({ key: videoUploads.key })
      .from(videoUploads)
      .where(lt(videoUploads.expiresAt, Date.now()))
      .orderBy(asc(videoUploads.expiresAt))
      .limit(REMOVALS_PER_CRON),
  );
  await db.batch([
    queueUploads(
      db,
      and(expired, notExists(db.select().from(videos).where(eq(videos.key, videoUploads.key)))),
    ),
    db.delete(videoUploads).where(expired),
  ]);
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
  await retireExpiredUploads(db).catch((error: unknown) => failed.push(error));
  await removeQueued(db, bucket, REMOVALS_PER_CRON).catch((error: unknown) => failed.push(error));
  if (failed.length > 0) throw new AggregateError(failed, 'video keepers');
}
