import { and, asc, eq, isNull, ne, sql } from 'drizzle-orm';

import { cookieTurn } from './auth-client';
import { call, Refused } from './call';
import { hearAnswer } from './consent';
import {
  acknowledgeConsent,
  cookieCrossed,
  isPaid,
  nextConsent,
  sessionNow,
  writePulledBackup,
  writeVideoCacheStale,
} from './store';
import { oneAtATime } from '@/lib/one-at-a-time';
import { account, LOCAL_ID } from '@/storage/account';
import { transact } from '@/storage/changes';
import { db } from '@/storage/database';
import { installId } from '@/storage/install';
import {
  challengeVersions,
  challenges,
  cloudVideos,
  outbox,
  runs,
  sets,
  streakEvents,
  syncCursors,
  workouts,
} from '@/storage/schema';
import { warn } from '@/lib/log';

const BATCH = 10;
const CURSOR = 'changes';
const PULLED = 'pulled';

type Result = { ok: true } | { ok: false; reason: string };
type Pulled =
  | { entity: 'challenge'; row: typeof challenges.$inferInsert }
  | { entity: 'challenge_version'; row: typeof challengeVersions.$inferInsert }
  | { entity: 'run'; row: typeof runs.$inferInsert }
  | {
      entity: 'workout';
      row: typeof workouts.$inferInsert & { sets: (typeof sets.$inferInsert)[] };
    }
  | { entity: 'streak_event'; row: typeof streakEvents.$inferInsert }
  | {
      entity: 'video';
      row: (typeof cloudVideos.$inferInsert & { id: string }) | { id: string; gone: true };
    }
  | { entity: 'video_backup'; row: { id: string; on: boolean } };
type Page = { rows: Pulled[]; cursor: number; more: boolean };

const cursorNow = () =>
  db().select().from(syncCursors).where(eq(syncCursors.stream, CURSOR)).get()?.cursor ?? '0';

const waiting = and(isNull(outbox.lastError), ne(outbox.entity, 'consent'));

async function sendConsents() {
  if (!nextConsent()) return;
  await cookieTurn(async () => {
    const kept = account();
    if (!kept || kept.id === LOCAL_ID || kept.signedOut || cookieCrossed()) return;
    const session = sessionNow();
    const stillSignedIn = () => sessionNow() === session && !account()?.signedOut;
    const id = installId();
    if (!id) throw new Error('No install id yet');

    for (let row = nextConsent(); row && stillSignedIn(); row = nextConsent()) {
      const { id: sequence, kind, policyVersion, granted } = row;
      const install =
        kind === 'ads' && granted ? await (await import('./install-facts')).installFacts() : null;
      if (nextConsent()?.id !== sequence) continue;
      if (!stillSignedIn()) return;
      await call('/consent', {
        method: 'PUT',
        body: {
          kind,
          policyVersion,
          granted,
          delivery: { installId: id, sequence },
          ...(install && { install }),
        },
      });
      acknowledgeConsent(sequence);
    }
  });
}

async function sendAll() {
  const kept = account();
  if (!kept || kept.id === LOCAL_ID || kept.signedOut || cookieCrossed()) return;
  const owner = kept.id;
  await sendConsents();
  if (account()?.id !== owner || account()?.signedOut) return;
  let batch = BATCH;
  for (;;) {
    const rows = db()
      .select()
      .from(outbox)
      .where(waiting)
      .orderBy(asc(outbox.id))
      .limit(batch)
      .all();
    if (rows.length === 0) return;
    const answer = await call<{ results: Result[] }>('/sync', {
      method: 'POST',
      body: {
        changes: rows.map(({ entity, entityId, op, payload }) => ({
          entity,
          entityId,
          op,
          payload,
        })),
      },
    }).catch((error: unknown) => {
      if (error instanceof Refused && error.status === 413) return 'over 1 MB' as const;
      throw error;
    });
    if (answer === null) throw new Error('/sync: no answer');
    if (account()?.id !== owner) return;
    if (answer === 'over 1 MB' && rows.length > 1) {
      batch = 1;
      continue;
    }
    const results: Result[] =
      answer === 'over 1 MB' ? [{ ok: false, reason: answer }] : answer.results;
    transact((tx) => {
      rows.forEach((row, i) => {
        const result = results[i];
        if (result?.ok) tx.delete(outbox).where(eq(outbox.id, row.id)).run();
        else {
          const reason = result?.reason ?? 'no answer';
          warn('sync', 'change refused', undefined, { entity: row.entity, op: row.op, reason });
          tx.update(outbox).set({ lastError: reason }).where(eq(outbox.id, row.id)).run();
        }
      });
    });
  }
}

function keepPage({ rows, cursor, more }: Page) {
  const mine = new Set(
    db()
      .select({ entity: outbox.entity, entityId: outbox.entityId })
      .from(outbox)
      .where(isNull(outbox.lastError))
      .all()
      .map((row) => `${row.entity}:${row.entityId}`),
  );
  transact(
    (tx) => {
      for (const { entity, row } of rows) {
        if (mine.has(`${entity}:${row.id}`)) continue;
        if (entity === 'challenge') {
          const { currentVersionId, visibility, retiredAt } = row;
          tx.insert(challenges)
            .values(row)
            .onConflictDoUpdate({
              target: challenges.id,
              set: {
                currentVersionId,
                visibility,
                retiredAt: sql`coalesce(${challenges.retiredAt}, ${retiredAt ?? null})`,
              },
            })
            .run();
        } else if (entity === 'challenge_version') {
          tx.insert(challengeVersions).values(row).onConflictDoNothing().run();
        } else if (entity === 'run') {
          const { endedOn, endReason, leaveReason } = row;
          tx.insert(runs)
            .values(row)
            .onConflictDoUpdate({ target: runs.id, set: { endedOn, endReason, leaveReason } })
            .run();
        } else if (entity === 'workout') {
          const { sets: done, ...workout } = row;
          tx.insert(workouts)
            .values(workout)
            .onConflictDoUpdate({
              target: workouts.id,
              set: { effort: sql`coalesce(${workout.effort ?? null}, ${workouts.effort})` },
            })
            .run();
          for (const set of done) tx.insert(sets).values(set).onConflictDoNothing().run();
        } else if (entity === 'streak_event') {
          tx.insert(streakEvents).values(row).onConflictDoNothing().run();
        } else if (entity === 'video') {
          if ('gone' in row) {
            const at = row.id.lastIndexOf(':');
            tx.delete(cloudVideos)
              .where(
                and(
                  eq(cloudVideos.setId, row.id.slice(0, at)),
                  eq(cloudVideos.take, Number(row.id.slice(at + 1))),
                ),
              )
              .run();
            writeVideoCacheStale(tx);
          } else {
            const { setId, take, type } = row;
            tx.insert(cloudVideos).values({ setId, take, type }).onConflictDoNothing().run();
          }
        } else if (entity === 'video_backup') {
          writePulledBackup(tx, row.on);
        }
      }
      tx.insert(syncCursors)
        .values({ stream: CURSOR, cursor: String(cursor) })
        .onConflictDoUpdate({ target: syncCursors.stream, set: { cursor: String(cursor) } })
        .run();
      if (!more)
        tx.insert(syncCursors)
          .values({ stream: PULLED, cursor: String(cursor) })
          .onConflictDoUpdate({ target: syncCursors.stream, set: { cursor: String(cursor) } })
          .run();
    },
    { foreignKeys: false },
  );
}

async function pullAll() {
  const owner = account()?.id;
  for (;;) {
    const after = cursorNow();
    const page = await call<Page>(`/sync?after=${after}`);
    if (!page) throw new Error('/sync: no answer');
    if (account()?.id !== owner || cursorNow() !== after) return false;
    keepPage(page);
    if (!page.more) return true;
  }
}

export const syncTurn = oneAtATime();

export const send = () => syncTurn(sendAll);

export const syncRound = (pull: boolean) =>
  syncTurn(async () => {
    const kept = account();
    if (!kept || kept.id === LOCAL_ID || kept.signedOut || cookieCrossed())
      return { refusedIn: null, pulled: false };
    await sendAll();
    if (!pull) return { refusedIn: null, pulled: false };
    let refusedIn: string | null = null;
    let pulled = false;
    if (isPaid()) {
      const session = sessionNow();
      pulled = await pullAll().catch((error: unknown) => {
        if (error instanceof Refused && error.status === 402) refusedIn = session;
        else throw error;
        return false;
      });
    }
    await hearAnswer().catch((error: unknown) => warn('sync', 'answer not heard', error));
    return { refusedIn, pulled };
  });

export const restored = () =>
  db().select().from(syncCursors).where(eq(syncCursors.stream, PULLED)).get() !== undefined;
