import { and, asc, eq, exists, gte, lt, lte, notExists, or, sql } from 'drizzle-orm';

import type { Db } from '../db/db';
import {
  changes,
  deletions,
  sets,
  user,
  videoBackups,
  videoKeepers,
  videoSweep,
  videos,
} from '../db/schema';
import type { Bindings } from '../env';
import { isPro } from '../pro/pro';
import { videoId } from '../sync/store';
import {
  abortUpload,
  copyLegacyVideo,
  finishPart,
  multipartPage,
  partUrl,
  type Multipart,
} from './multipart';

const HOUR = 3_600_000;
const ADMISSION_MS = 6 * HOUR;
export const GRACE_MS = 30 * 24 * HOUR;
export const MAX_VIDEO_BYTES = 300 * 1024 ** 2;
const CHECK_EVERY_MS = 20 * HOUR;
const CHECKS_PER_RUN = 50;
const PAGES_PER_RUN = 5;
const ABORTS_PER_RUN = 100;
const LEGACY_COPIES_PER_RUN = 12;
const PREFIX = 'videos-v2/';
const LEGACY = 'videos/';

export type Take = { userId: string; setId: string; take: number };
export type Upload = Take & { type: 'mp4' | 'mov' };

const prefixOf = (take: Take, generation: string) =>
  `${PREFIX}${take.userId}/${take.setId}/${take.take}/${generation}/`;
const attempt = (at: number, type: Upload['type']) =>
  `${String(at).padStart(13, '0')}-${crypto.randomUUID()}.${type}`;
const issuedAt = (key: string) => Number(key.split('/').at(-1)?.split('-', 1)[0]);
const under = (root: string, userId: string) =>
  and(gte(videos.key, `${root}${userId}/`), lt(videos.key, `${root}${userId}0`));
export const keptUnder = (userId: string) => or(under(LEGACY, userId), under(PREFIX, userId));

const ofTake = ({ userId, setId, take }: Take) =>
  and(eq(videos.userId, userId), eq(videos.setId, setId), eq(videos.take, take));
const living = (db: Db, userId: string) =>
  and(
    exists(db.select().from(user).where(eq(user.id, userId))),
    notExists(db.select().from(deletions).where(eq(deletions.userId, userId))),
  );
const ownedSet = (take: Take) => and(eq(sets.userId, take.userId), eq(sets.id, take.setId));
const synced = (db: Db, take: Take) => exists(db.select().from(sets).where(ownedSet(take)));
const backupOwner = (db: Db, userId: string) =>
  and(eq(videoBackups.userId, userId), living(db, userId));
const backupOf = (db: Db, userId: string) =>
  db
    .select({ backingUp: videoBackups.backingUp, generation: videoBackups.generation })
    .from(videoBackups)
    .where(backupOwner(db, userId));
const admitted = (at: number) => sql`${at} > (select cutoff from ${videoSweep} where id = 1)`;

export async function uploadLink(db: Db, env: Bindings, take: Upload, size: number) {
  const now = Date.now();
  const [[backup], [set], [issued]] = await db.batch([
    backupOf(db, take.userId),
    db.select({ id: sets.id }).from(sets).where(ownedSet(take)),
    db
      .update(videoSweep)
      .set({
        lastIssuedAt: sql`max(${videoSweep.lastIssuedAt} + 1, ${now}, ${videoSweep.cutoff} + 1)`,
      })
      .where(
        and(
          eq(videoSweep.id, 1),
          synced(db, take),
          exists(
            db
              .select()
              .from(videoBackups)
              .where(and(backupOwner(db, take.userId), eq(videoBackups.backingUp, true))),
          ),
        ),
      )
      .returning({ at: videoSweep.lastIssuedAt }),
  ]);
  if (!backup?.backingUp) return 'backupOff';
  if (!set) return 'notSynced';
  if (!issued) throw new Error('video sweep state is missing');
  const key = prefixOf(take, backup.generation) + attempt(issued.at, take.type);
  return { url: await partUrl(env, key, size) };
}

async function completedUnder(bucket: R2Bucket, prefix: string) {
  const found: R2Object[] = [];
  let cursor: string | undefined;
  do {
    const page = await bucket.list({ prefix, cursor });
    found.push(...page.objects);
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor);
  return found;
}

async function pendingUnder(env: Bindings, prefix: string) {
  const found: Multipart[] = [];
  let after = '';
  do {
    const page = await multipartPage(env, prefix, after);
    found.push(...page.uploads);
    after = page.next;
  } while (after);
  return found;
}

async function landedVideo(
  env: Bindings,
  take: Upload,
  prefix: string,
  cutoff: number,
  kept?: string,
) {
  const [done, pending] = await Promise.all([
    completedUnder(env.VIDEOS, prefix),
    pendingUnder(env, prefix),
  ]);
  const candidates = [...done, ...pending]
    .filter(
      ({ key }) =>
        key.startsWith(prefix) &&
        key.endsWith('.' + take.type) &&
        issuedAt(key) > cutoff &&
        (!kept?.startsWith(prefix) || key > kept),
    )
    .sort((a, b) => (a.key > b.key ? -1 : Number(a.key < b.key)));
  for (const candidate of candidates) {
    const object =
      'uploadId' in candidate ? await finishPart(env, candidate, MAX_VIDEO_BYTES) : candidate;
    if (object === 'tooBig' || (object && object.size > MAX_VIDEO_BYTES)) return 'tooBig';
    if (object) return object;
  }
  return null;
}

export async function keepVideo(db: Db, env: Bindings, take: Upload, pro: boolean) {
  if (!pro) return 'notPro';
  const [[backup], [kept], [sweep]] = await db.batch([
    backupOf(db, take.userId),
    db.select({ key: videos.key, type: videos.type }).from(videos).where(ofTake(take)),
    db.select({ cutoff: videoSweep.cutoff }).from(videoSweep).where(eq(videoSweep.id, 1)),
  ]);
  if (!backup?.backingUp) return 'backupOff';
  const prefix = prefixOf(take, backup.generation);
  const landed = await landedVideo(env, take, prefix, sweep?.cutoff ?? 0, kept?.key);
  const mayKeep = and(
    backupOwner(db, take.userId),
    synced(db, take),
    eq(videoBackups.backingUp, true),
    eq(videoBackups.generation, backup.generation),
  );
  if (landed === 'tooBig') return 'tooBig';
  if (!landed) {
    if (kept?.type !== take.type || !(await env.VIDEOS.head(kept.key))) return 'retry';
    const [unchanged] = await db
      .select({ key: videos.key })
      .from(videos)
      .where(
        and(
          ofTake(take),
          eq(videos.key, kept.key),
          exists(db.select().from(videoBackups).where(mayKeep)),
        ),
      );
    return unchanged ? 'kept' : 'retry';
  }
  const { key } = landed;
  const available = and(mayKeep, admitted(issuedAt(key)));
  const now = Date.now();
  const saved = and(
    ofTake(take),
    eq(videos.key, key),
    exists(db.select().from(videoBackups).where(available)),
  );
  const [stored] = await db.batch([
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
          .where(available),
      )
      .onConflictDoUpdate({
        target: [videos.userId, videos.setId, videos.take],
        set: { type: take.type, key },
        setWhere: or(
          sql`substr(${videos.key}, 1, ${prefix.length}) <> ${prefix}`,
          lte(videos.key, key),
        ),
      })
      .returning({ key: videos.key }),
    db
      .insert(videoKeepers)
      .select(
        db
          .select({ userId: videos.userId, checkedAt: sql<number>`${now}`.as('checked_at') })
          .from(videos)
          .where(saved),
      )
      .onConflictDoUpdate({
        target: videoKeepers.userId,
        set: { checkedAt: sql`max(${videoKeepers.checkedAt} + 1, ${now})`, proEndedAt: null },
      }),
    db.run(sql`insert or replace into ${changes} (user_id, entity, entity_id)
      select ${videos.userId}, 'video', ${videoId} from ${videos} where ${saved}`),
  ]);
  return stored.length ? 'kept' : 'retry';
}

export async function videoKeyFor(db: Db, take: Take) {
  const [kept] = await db.select({ key: videos.key }).from(videos).where(ofTake(take));
  return kept?.key;
}

export const removeAccountVideos = (db: Db, userId: string) =>
  [
    db.delete(videos).where(eq(videos.userId, userId)),
    db.delete(videoKeepers).where(eq(videoKeepers.userId, userId)),
    db.delete(videoBackups).where(eq(videoBackups.userId, userId)),
  ] as const;

export async function dropVideos(db: Db, userId: string, endedAtCheck?: number) {
  const asked = endedAtCheck === undefined;
  const allowed = asked
    ? living(db, userId)
    : exists(
        db
          .select()
          .from(videoKeepers)
          .where(and(eq(videoKeepers.userId, userId), eq(videoKeepers.checkedAt, endedAtCheck))),
      );
  const theirs = and(eq(videos.userId, userId), allowed);
  const generation = crypto.randomUUID();
  await db.batch([
    asked
      ? db.run(sql`insert into ${videoBackups} (user_id, backing_up, generation)
          select ${userId}, 0, ${generation} where ${allowed}
          on conflict(user_id) do update set backing_up = 0, generation = excluded.generation`)
      : db
          .update(videoBackups)
          .set({ generation })
          .where(and(eq(videoBackups.userId, userId), allowed)),
    ...(asked
      ? [
          db.run(sql`insert or replace into ${changes} (user_id, entity, entity_id)
      select ${userId}, 'video_backup', 'mine' where ${allowed}`),
        ]
      : []),
    db.run(sql`insert or replace into ${changes} (user_id, entity, entity_id)
      select ${videos.userId}, 'video', ${videoId} from ${videos} where ${theirs}`),
    db.delete(videos).where(theirs),
    db.delete(videoKeepers).where(and(eq(videoKeepers.userId, userId), allowed)),
  ]);
}

async function checkKeeper(env: Bindings, db: Db, kept: { userId: string; checkedAt: number }) {
  const current = and(
    eq(videoKeepers.userId, kept.userId),
    eq(videoKeepers.checkedAt, kept.checkedAt),
  );
  const checkedAt = Math.max(Date.now(), kept.checkedAt + 1);
  const pro = await isPro(env, db, kept.userId).catch(async (error: unknown) => {
    await db.update(videoKeepers).set({ checkedAt }).where(current);
    throw error;
  });
  const [keeper] = await db
    .update(videoKeepers)
    .set({
      checkedAt,
      proEndedAt: pro ? null : sql`coalesce(${videoKeepers.proEndedAt}, ${checkedAt})`,
    })
    .where(current)
    .returning({ proEndedAt: videoKeepers.proEndedAt });
  if (keeper?.proEndedAt != null && keeper.proEndedAt + GRACE_MS <= checkedAt) {
    await dropVideos(db, kept.userId, checkedAt);
  }
}

async function checkKeepers(env: Bindings, db: Db) {
  const gone = (
    id: typeof videos.userId | typeof videoKeepers.userId | typeof videoBackups.userId,
  ) => notExists(db.select().from(user).where(eq(user.id, id)));
  const [, , , due] = await db.batch([
    db.delete(videos).where(gone(videos.userId)),
    db.delete(videoKeepers).where(gone(videoKeepers.userId)),
    db.delete(videoBackups).where(gone(videoBackups.userId)),
    db
      .select({ userId: videoKeepers.userId, checkedAt: videoKeepers.checkedAt })
      .from(videoKeepers)
      .where(lt(videoKeepers.checkedAt, Date.now() - CHECK_EVERY_MS))
      .orderBy(asc(videoKeepers.checkedAt))
      .limit(CHECKS_PER_RUN),
  ]);
  const failed: unknown[] = [];
  for (const keeper of due) {
    await checkKeeper(env, db, keeper).catch((error: unknown) => failed.push(error));
  }
  if (failed.length) throw new AggregateError(failed, 'video keepers');
}

async function collectible(db: Db, keys: string[]) {
  if (!keys.length) return new Set<string>();
  const candidates = keys.map((key) => {
    const [, owner, , , generation] = key.split('/');
    return { key, owner, generation, issued: issuedAt(key), legacy: key.startsWith(LEGACY) };
  });
  const rows = await db.all<{ key: string }>(sql`
    with candidates as (
      select value ->> '$.key' as key, value ->> '$.owner' as owner,
        value ->> '$.generation' as generation, value ->> '$.issued' as issued,
        value ->> '$.legacy' as legacy
      from json_each(${JSON.stringify(candidates)})
    )
    select c.key from candidates c
    where not exists (select 1 from ${videos} where key = c.key)
      and (c.legacy = 1 or c.issued is null or c.issued <= (select cutoff from ${videoSweep} where id = 1)
        or (c.generation is not null and not exists (
          select 1 from ${videoBackups} b join ${user} u on u.id = b.user_id
          where b.user_id = c.owner and b.generation = c.generation
            and not exists (select 1 from ${deletions} where user_id = c.owner)
        )))`);
  return new Set(rows.map(({ key }) => key));
}

async function sweepObjects(env: Bindings, db: Db, after: string, root: string) {
  const legacy = root === LEGACY;
  const checkpoint = legacy ? videoSweep.legacyAfter : videoSweep.objectsAfter;
  const failed: unknown[] = [];
  for (let pageNo = 0; pageNo < PAGES_PER_RUN; pageNo++) {
    const page = await env.VIDEOS.list({
      prefix: root,
      startAfter: after || undefined,
      limit: 1000,
    });
    const garbage = await collectible(
      db,
      page.objects.map(({ key }) => key),
    );
    if (garbage.size) {
      await env.VIDEOS.delete([...garbage]).catch((error: unknown) => failed.push(error));
    }
    const next = page.truncated ? page.objects.at(-1)?.key : '';
    if (next === undefined || (next && next <= after))
      throw new Error('R2 object listing did not advance');
    await db
      .update(videoSweep)
      .set(root === LEGACY ? { legacyAfter: next } : { objectsAfter: next })
      .where(
        and(
          eq(videoSweep.id, 1),
          eq(checkpoint, after),
          legacy ? eq(videoSweep.legacyPhase, 2) : undefined,
        ),
      );
    if (!next) break;
    after = next;
  }
  if (failed.length) throw new AggregateError(failed, 'video object cleanup');
}

async function migrateLegacy(env: Bindings, db: Db, after: string) {
  const rows = await db
    .selectDistinct({ key: videos.key })
    .from(videos)
    .where(and(gte(videos.key, LEGACY), lt(videos.key, 'videos0'), sql`${videos.key} > ${after}`))
    .orderBy(asc(videos.key))
    .limit(LEGACY_COPIES_PER_RUN);
  const failed: unknown[] = [];
  for (const { key } of rows) {
    await migrateLegacyObject(env, db, key).catch((error: unknown) => failed.push(error));
  }
  const next = rows.length === LEGACY_COPIES_PER_RUN ? (rows.at(-1)?.key ?? '') : '';
  await db
    .update(videoSweep)
    .set({ legacyAfter: next })
    .where(
      and(eq(videoSweep.id, 1), eq(videoSweep.legacyPhase, 1), eq(videoSweep.legacyAfter, after)),
    );
  if (failed.length) throw new AggregateError(failed, 'legacy video migration');
}

async function migrateLegacyObject(env: Bindings, db: Db, key: string) {
  const source = await env.VIDEOS.head(key);
  if (!source) throw new Error('legacy video is missing');
  const at = Date.now();
  const target = `${PREFIX}${key.split('/')[1]}/migrated/${attempt(at, key.endsWith('.mov') ? 'mov' : 'mp4')}`;
  const copied = await copyLegacyVideo(env, source, target);
  if (copied?.size !== source.size) throw new Error('legacy video changed while being copied');
  await db
    .update(videos)
    .set({ key: target })
    .where(and(eq(videos.key, key), admitted(at)));
}

async function sweepUploads(env: Bindings, db: Db, after: string) {
  const failed: unknown[] = [];
  let abortsLeft = ABORTS_PER_RUN;
  for (let pageNo = 0; pageNo < PAGES_PER_RUN; pageNo++) {
    const page = await multipartPage(env, PREFIX, after);
    const garbage = await collectible(
      db,
      page.uploads.map(({ key }) => key),
    );
    let next = page.next;
    for (const upload of page.uploads) {
      if (!garbage.has(upload.key)) continue;
      await abortUpload(env, upload).catch((error: unknown) => failed.push(error));
      if (--abortsLeft === 0) {
        next = upload.key;
        break;
      }
    }
    await db
      .update(videoSweep)
      .set({ uploadsAfter: next })
      .where(and(eq(videoSweep.id, 1), eq(videoSweep.uploadsAfter, after)));
    if (!next || !abortsLeft) break;
    after = next;
  }
  if (failed.length) throw new AggregateError(failed, 'multipart cleanup');
}

export async function sweepVideos(env: Bindings, db: Db) {
  const [sweep] = await db
    .update(videoSweep)
    .set({ cutoff: sql`max(${videoSweep.cutoff}, ${Date.now() - ADMISSION_MS})` })
    .where(eq(videoSweep.id, 1))
    .returning();
  if (!sweep) throw new Error('video sweep state is missing');
  const failed: unknown[] = [];
  await checkKeepers(env, db).catch((error: unknown) => failed.push(error));
  const runs = await Promise.allSettled([
    sweepObjects(env, db, sweep.objectsAfter, PREFIX),
    sweepUploads(env, db, sweep.uploadsAfter),
    ...(sweep.legacyPhase === 1 ? [migrateLegacy(env, db, sweep.legacyAfter)] : []),
    ...(sweep.legacyPhase === 2 ? [sweepObjects(env, db, sweep.legacyAfter, LEGACY)] : []),
  ]);
  failed.push(...runs.flatMap((run) => (run.status === 'rejected' ? [run.reason] : [])));
  if (failed.length) throw new AggregateError(failed, 'video reconciliation');
}
