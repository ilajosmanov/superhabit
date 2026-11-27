import * as Sentry from '@sentry/cloudflare';
import { and, eq, gte, inArray, lt, ne, or, sql, type SQL } from 'drizzle-orm';

import type { Db } from '../db/db';
import { coachJobJoins, coachJobs } from '../db/schema';
import type { Bindings } from '../env';
import { latestQuery, latestRow, monthOf, reviewRow, storedReport, utcToday } from './store';
import { finish, type CoachParams } from './workflow';
import type { Job, Latest } from '@/coach/job';
import { MIN_TRAINED_DAYS } from '@/coach/month';
import type { Profile } from '@/coach/profile';
import { readReport } from '@/coach/report';

const DAILY_REVIEWS = 5;
const NEXTS_A_REVIEW = 5;
const STALE_MS = 30_000;
const CEILING_MS = 15 * 60_000;
const RETENTION = { successRetention: '1 hour', errorRetention: '1 day' } as const;

export type Ask =
  | { kind: 'review'; today: string }
  | { kind: 'next'; profile: Profile; review: number };

type Refusal =
  | { kind: 'too few days'; trainedDays: number }
  | { kind: 'no review' }
  | { kind: 'newer review' }
  | { kind: 'limit' }
  | { kind: 'taken' };

export type Started = { kind: 'started'; job: string } | Refusal;

const tracked = {
  id: coachJobs.id,
  status: coachJobs.status,
  createdAt: coachJobs.createdAt,
  reviewId: coachJobs.reviewId,
};

type Tracked = Pick<typeof coachJobs.$inferSelect, keyof typeof tracked>;

const tries = (db: Db, userId: string, of: SQL | undefined) =>
  db.$count(coachJobs, and(eq(coachJobs.userId, userId), ne(coachJobs.status, 'failed'), of));

async function notToPlan(db: Db, userId: string, review: number): Promise<Refusal | null> {
  const row = await latestRow(db, userId);
  if (row?.id === review && readReport(row)) return null;
  const older = row && row.id > review && (await reviewRow(db, userId, review));
  return older ? { kind: 'newer review' } : { kind: 'no review' };
}

async function prepared(
  db: Db,
  userId: string,
  ask: Ask,
): Promise<{ params: CoachParams } | Refusal> {
  if (ask.kind === 'review') {
    const today = and(
      eq(coachJobs.kind, 'review'),
      gte(coachJobs.createdAt, Date.parse(utcToday())),
    );
    // shortcut: the count is read before the insert, so a POST stalled past another job's end can go one over the limit; put the count in the insert if the bill shows it.
    if ((await tries(db, userId, today)) >= DAILY_REVIEWS) return { kind: 'limit' };
    const { trainedDays } = await monthOf(db, userId, ask.today);
    if (trainedDays < MIN_TRAINED_DAYS) return { kind: 'too few days', trainedDays };
    return { params: ask };
  }
  const plans = and(eq(coachJobs.kind, 'next'), eq(coachJobs.reviewId, ask.review));
  if ((await tries(db, userId, plans)) >= NEXTS_A_REVIEW) return { kind: 'limit' };
  return { params: { kind: 'next', reviewId: ask.review, profile: ask.profile } };
}

async function runningJob(env: Bindings, db: Db, userId: string, kind: Ask['kind']) {
  const [busy] = await db
    .select(tracked)
    .from(coachJobs)
    .where(
      and(eq(coachJobs.userId, userId), eq(coachJobs.kind, kind), eq(coachJobs.status, 'running')),
    );
  return busy && (await settled(env, db, busy)).status === 'running' ? busy : null;
}

async function askedBefore(db: Db, userId: string, id: string, ask: Ask): Promise<Started | null> {
  const joined = db
    .select({ id: coachJobJoins.jobId })
    .from(coachJobJoins)
    .where(eq(coachJobJoins.id, id));
  const [row] = await db
    .select({ id: coachJobs.id, userId: coachJobs.userId, kind: coachJobs.kind })
    .from(coachJobs)
    .where(or(eq(coachJobs.id, id), inArray(coachJobs.id, joined)));
  if (!row) return null;
  return row.userId === userId && row.kind === ask.kind
    ? { kind: 'started', job: row.id }
    : { kind: 'taken' };
}

export async function start(
  env: Bindings,
  db: Db,
  userId: string,
  id: string,
  ask: Ask,
): Promise<Started> {
  const before = await askedBefore(db, userId, id, ask);
  if (before) return before;
  const refused = ask.kind === 'next' ? await notToPlan(db, userId, ask.review) : null;
  if (refused) return refused;
  const running = await runningJob(env, db, userId, ask.kind);
  if (running && (ask.kind === 'review' || running.reviewId === ask.review)) {
    const joined = await db.get<{ id: string }>(
      sql`insert into ${coachJobJoins} (id, job_id)
          select ${id}, id from ${coachJobs}
          where id = ${running.id} and user_id = ${userId}
            and not exists (select 1 from ${coachJobs} where id = ${id})
          on conflict do nothing returning id`,
    );
    return joined ? { kind: 'started', job: running.id } : start(env, db, userId, id, ask);
  }
  const ready = await prepared(db, userId, ask);
  if (!('params' in ready)) return ready;
  const { params } = ready;
  if (running && params.kind === 'next') {
    const [replaced] = await db
      .update(coachJobs)
      .set({ status: 'failed', finishedAt: Date.now() })
      .where(
        and(
          eq(coachJobs.id, running.id),
          eq(coachJobs.userId, userId),
          eq(coachJobs.status, 'running'),
          lt(coachJobs.reviewId, params.reviewId),
        ),
      )
      .returning({ id: coachJobs.id });
    if (!replaced) return start(env, db, userId, id, ask);
  }
  const reviewId = params.kind === 'next' ? params.reviewId : null;
  const inserted = await db.get<{ id: string }>(
    sql`insert into ${coachJobs} (id, user_id, kind, status, review_id, created_at)
        select ${id}, ${userId}, ${params.kind}, 'running', ${reviewId}, ${Date.now()}
        where not exists (select 1 from ${coachJobJoins} where id = ${id})
        on conflict do nothing returning id`,
  );
  if (!inserted) return start(env, db, userId, id, ask);
  try {
    await env.COACH_JOBS.create({ id, params, retention: RETENTION });
  } catch (error) {
    const made = await instanceStatus(env, id).then(
      (status) => status !== 'gone',
      () => false,
    );
    if (made) return { kind: 'started', job: id };
    await finish(db, id, 'failed');
    throw error;
  }
  return { kind: 'started', job: id };
}

const ENDED = new Set(['errored', 'terminated', 'complete', 'gone']);

const isMissing = (error: unknown) =>
  error instanceof Error && error.message.includes('instance.not_found');

async function instanceStatus(env: Bindings, id: string) {
  try {
    return (await (await env.COACH_JOBS.get(id)).status()).status;
  } catch (error) {
    if (isMissing(error)) return 'gone';
    throw error;
  }
}

async function stopped(env: Bindings, db: Db, id: string) {
  await finish(db, id, 'failed');
  Sentry.captureMessage('coach job stopped at its ceiling', { level: 'error', extra: { job: id } });
  try {
    await (await env.COACH_JOBS.get(id)).terminate();
  } catch (error) {
    Sentry.captureException(error);
  }
}

async function settled(env: Bindings, db: Db, job: Tracked): Promise<Tracked> {
  const age = Date.now() - job.createdAt;
  if (job.status !== 'running' || age < STALE_MS) return job;
  if (age >= CEILING_MS) await stopped(env, db, job.id);
  else if (ENDED.has(await instanceStatus(env, job.id))) await finish(db, job.id, 'failed');
  else return job;
  const [now] = await db.select(tracked).from(coachJobs).where(eq(coachJobs.id, job.id));
  return now ?? { ...job, status: 'failed' };
}

export async function polled(
  env: Bindings,
  db: Db,
  userId: string,
  id: string,
): Promise<Job | null> {
  const [job] = await db
    .select(tracked)
    .from(coachJobs)
    .where(and(eq(coachJobs.id, id), eq(coachJobs.userId, userId)));
  if (!job) return null;
  const { status, reviewId } = await settled(env, db, job);
  if (status !== 'written') return { status };
  return { status, report: reviewId === null ? null : await storedReport(db, userId, reviewId) };
}

export async function latest(db: Db, userId: string): Promise<Latest> {
  const [[row], running] = await db.batch([
    latestQuery(db, userId),
    db
      .select({ id: coachJobs.id, kind: coachJobs.kind, reviewId: coachJobs.reviewId })
      .from(coachJobs)
      .where(and(eq(coachJobs.userId, userId), eq(coachJobs.status, 'running'))),
  ]);
  const report = row ? readReport(row) : null;
  const review = running.find((job) => job.kind === 'review');
  const next = running.find((job) => job.kind === 'next');
  return {
    report,
    running: {
      review: review?.id ?? null,
      next: report && next?.reviewId === row?.id ? next.id : null,
    },
  };
}
