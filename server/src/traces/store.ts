import { and, eq, gte, isNull, notExists, or, sql } from 'drizzle-orm';

import type { Db } from '../db/db';
import { consents, sets, traces, user } from '../db/schema';
import { readHeader } from './header';

// shortcut: accounts holding the same set id share one file; only one phone's next account resends its sets
// (`startOver`), and a file both uploaded goes with the deleted one's sweep. Key by a server-made id if that bites.
const keyOf = (setId: string) => `traces/${setId}.sht`;

const CHUNK = 45;
const ACCOUNTS_PER_SWEEP = 50;
const TRACES_PER_SWEEP = 60 * CHUNK;
const DAILY_QUOTA = 1024 ** 3;
const DAY_MS = 86_400_000;
const sharedBytes = sql<number>`coalesce(sum(${traces.bytes}), 0)`;
const sharedToday = () => gte(traces.uploadedAt, Math.floor(Date.now() / DAY_MS) * DAY_MS);

export const allSharedBytes = async (db: Db) =>
  (await db.select({ bytes: sharedBytes }).from(traces))[0]?.bytes ?? 0;

export const accountsAtQuota = async (db: Db) =>
  (
    await db
      .select({ userId: traces.userId })
      .from(traces)
      .where(sharedToday())
      .groupBy(traces.userId)
      .having(gte(sharedBytes, DAILY_QUOTA))
  ).length;

const sharing = (db: Db, userId: string) =>
  db
    .select({ id: consents.id })
    .from(consents)
    .innerJoin(user, eq(user.id, consents.userId))
    .where(
      and(eq(consents.userId, userId), eq(consents.kind, 'traces'), isNull(consents.withdrawnAt)),
    );

export const sharesTraces = async (db: Db, userId: string) =>
  (await sharing(db, userId)).length > 0;

// shortcut: the quota is read before the upload, not with it, so each upload that passes may take the account
// past it by one trace (8 MB), parallel uploads included. Check and add in one statement if overshoot matters.
async function mayKeep(db: Db, userId: string, setId: string) {
  const [shared, synced, [kept]] = await db.batch([
    sharing(db, userId),
    db
      .select({ id: sets.id })
      .from(sets)
      .where(and(eq(sets.userId, userId), eq(sets.id, setId))),
    db
      .select({ bytes: sharedBytes })
      .from(traces)
      .where(and(eq(traces.userId, userId), sharedToday())),
  ]);
  return {
    consentId: shared[0]?.id ?? null,
    synced: synced.length > 0,
    full: (kept?.bytes ?? 0) >= DAILY_QUOTA,
  };
}

type TraceOutcome = 'kept' | 'sharingOff' | 'full' | 'notSynced' | 'notATrace';

export async function offerTrace(
  db: Db,
  bucket: R2Bucket,
  { userId, setId }: { userId: string; setId: string },
  read: () => Promise<ArrayBuffer>,
): Promise<TraceOutcome> {
  const { consentId, synced, full } = await mayKeep(db, userId, setId);
  if (!consentId) return 'sharingOff';
  if (full) return 'full';
  if (!synced) return 'notSynced';
  const file = await read();
  const header = await readHeader(file);
  if (header?.setId !== setId) return 'notATrace';
  const sharedAtCapture = header.consent.some((given) => given.startsWith('traces@'));
  if (!sharedAtCapture && header.asked) return 'notATrace';
  return (await keepTrace(db, bucket, { userId, setId, consentId }, file)) ? 'kept' : 'sharingOff';
}

// shortcut: a deletion racing the put and then a failed second row write leaves a file without a row; add
// a bucket listing to the sweep if R2 ever holds files that D1 doesn't.
async function keepTrace(
  db: Db,
  bucket: R2Bucket,
  { userId, setId, consentId }: { userId: string; setId: string; consentId: string },
  file: ArrayBuffer,
) {
  const row = () => {
    const stamp = { writeId: crypto.randomUUID(), bytes: file.byteLength, uploadedAt: Date.now() };
    return { stamp, write: db.insert(traces).values({ userId, setId, ...stamp }) };
  };
  await row().write.onConflictDoNothing();
  await bucket.put(keyOf(setId), file);
  const landed = row();
  const [, [inForce]] = await db.batch([
    landed.write.onConflictDoUpdate({ target: [traces.userId, traces.setId], set: landed.stamp }),
    sharing(db, userId),
  ]);
  if (inForce?.id === consentId) return true;
  await bucket.delete(keyOf(setId));
  await db.delete(traces).where(of(userId, [{ setId, writeId: landed.stamp.writeId }]));
  return false;
}

const of = (userId: string, rows: { setId: string; writeId: string }[]) =>
  and(
    eq(traces.userId, userId),
    or(...rows.map((row) => and(eq(traces.setId, row.setId), eq(traces.writeId, row.writeId)))),
  );

const keptBy = (db: Db, userId: string, most = Number.MAX_SAFE_INTEGER) =>
  db
    .select({ setId: traces.setId, writeId: traces.writeId })
    .from(traces)
    .where(eq(traces.userId, userId))
    .limit(most);

async function deleteTraces(
  db: Db,
  bucket: R2Bucket,
  userId: string,
  kept: { setId: string; writeId: string }[],
  started: (traces: number) => void = () => {},
) {
  for (let i = 0; i < kept.length; i += CHUNK) {
    const rows = kept.slice(i, i + CHUNK);
    started(rows.length);
    await bucket.delete(rows.map((row) => keyOf(row.setId)));
    await db.delete(traces).where(of(userId, rows));
  }
}

// shortcut: a deletion that read its rows before sharing was given again can still delete the key of a
// file uploaded since, leaving its row with no file (a trace lost, nothing kept). Nothing reads the files
// yet: have the training export skip a row without a file.
export const dropTraces = async (db: Db, bucket: R2Bucket, userId: string) =>
  deleteTraces(db, bucket, userId, await keptBy(db, userId));

export async function sweepTraces(db: Db, bucket: R2Bucket) {
  const left = await db
    .selectDistinct({ userId: traces.userId })
    .from(traces)
    .where(
      or(
        notExists(db.select().from(user).where(eq(user.id, traces.userId))),
        notExists(
          db
            .select()
            .from(consents)
            .where(
              and(
                eq(consents.userId, traces.userId),
                eq(consents.kind, 'traces'),
                isNull(consents.withdrawnAt),
              ),
            ),
        ),
      ),
    )
    .orderBy(sql`random()`)
    .limit(ACCOUNTS_PER_SWEEP);
  const failed: unknown[] = [];
  let room = TRACES_PER_SWEEP;
  for (const { userId } of left) {
    if (room === 0) break;
    try {
      await deleteTraces(db, bucket, userId, await keptBy(db, userId, room), (traces) => {
        room -= traces;
      });
    } catch (error) {
      failed.push(error);
    }
  }
  if (failed.length > 0) throw new AggregateError(failed, 'trace sweep');
}
