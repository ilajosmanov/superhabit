import { WorkflowEntrypoint, type WorkflowEvent, type WorkflowStep } from 'cloudflare:workers';
import { and, eq, exists, inArray, sql } from 'drizzle-orm';

import { open, type Db } from '../db/db';
import { coachJobs, coachReviews } from '../db/schema';
import type { Bindings } from '../env';
import { lookedBack, readBefore } from './prompt';
import { latestRow, monthOf, reviewRow } from './store';
import { coachModel, WRITING_MS, writeNext, writeReview } from './write';
import type { Profile } from '@/coach/profile';
import { readReport } from '@/coach/report';

export type CoachParams =
  | { kind: 'review'; today: string }
  | { kind: 'next'; reviewId: number; profile: Profile };

export type Status = (typeof coachJobs.$inferSelect)['status'];

export type Answer =
  | {
      kind: 'review';
      writtenOn: string;
      month: string;
      review: NonNullable<Awaited<ReturnType<typeof writeReview>>>;
    }
  | {
      kind: 'next';
      reviewId: number;
      next: NonNullable<Awaited<ReturnType<typeof writeNext>>> & { profile: Profile };
    };

const stillRunning = (id: string) => and(eq(coachJobs.id, id), eq(coachJobs.status, 'running'));

export const finish = (db: Db, id: string, status: Exclude<Status, 'running'>) =>
  db.update(coachJobs).set({ status, finishedAt: Date.now() }).where(stillRunning(id));

const owner = (db: Db, job: string) =>
  db.select({ userId: coachJobs.userId }).from(coachJobs).where(stillRunning(job));

export async function kept(db: Db, job: string, answer: Answer | null) {
  if (!answer) return void (await finish(db, job, 'refused'));
  const now = Date.now();
  if (answer.kind === 'review') {
    await db.batch([
      db.run(
        sql`insert into ${coachReviews} (user_id, written_on, month, review, created_at) select user_id, ${answer.writtenOn}, ${answer.month}, ${JSON.stringify(answer.review)}, ${now} from ${coachJobs} where ${stillRunning(job)}`,
      ),
      db
        .update(coachJobs)
        .set({
          status: 'written',
          finishedAt: now,
          reviewId: sql`(select max(id) from ${coachReviews} where user_id = ${coachJobs}.user_id)`,
        })
        .where(stillRunning(job)),
    ]);
    return;
  }
  const review = db
    .select({ id: coachReviews.id })
    .from(coachReviews)
    .where(and(eq(coachReviews.id, answer.reviewId), eq(coachReviews.userId, coachJobs.userId)));
  await db.batch([
    db
      .update(coachReviews)
      .set({ next: answer.next })
      .where(
        and(eq(coachReviews.id, answer.reviewId), inArray(coachReviews.userId, owner(db, job))),
      ),
    db
      .update(coachJobs)
      .set({ status: 'written', finishedAt: now })
      .where(and(stillRunning(job), exists(review))),
    finish(db, job, 'failed'),
  ]);
}

const WRITING = {
  retries: { limit: 2, delay: '5 seconds', backoff: 'exponential' },
  timeout: WRITING_MS,
} as const;
const STORING = {
  retries: { limit: 5, delay: '1 second', backoff: 'exponential' },
  timeout: '30 seconds',
} as const;

async function written(env: Bindings, job: string, params: CoachParams): Promise<Answer | null> {
  const db = open(env);
  const [found] = await db
    .select({ userId: coachJobs.userId })
    .from(coachJobs)
    .where(eq(coachJobs.id, job));
  if (!found) return null;
  const { userId } = found;
  const running = async () => {
    const [now] = await owner(db, job);
    if (now && now.userId !== userId) throw new Error(`job ${job} changed account while it read`);
    return now !== undefined;
  };
  const model = coachModel(env.OPENCODE_API_KEY);
  if (params.kind === 'review') {
    const [month, last] = await Promise.all([
      monthOf(db, userId, params.today),
      latestRow(db, userId),
    ]);
    if (!(await running())) return null;
    const review = await writeReview(model, { month, before: readBefore(last) });
    return (
      review && { kind: 'review', writtenOn: params.today, month: JSON.stringify(month), review }
    );
  }
  const row = await reviewRow(db, userId, params.reviewId);
  const shown = row && readReport(row);
  if (!row || !shown) throw new Error(`review ${params.reviewId} is gone or no longer reads`);
  const [month, last] = await Promise.all([
    monthOf(db, userId, shown.writtenOn),
    latestRow(db, userId, row.id),
  ]);
  if (!(await running())) return null;
  const next = await writeNext(model, {
    month: { ...month, trainedByWeekday: shown.month.trainedByWeekday },
    profile: params.profile,
    review: lookedBack(shown.review),
    before: readBefore(last),
  });
  return next && { kind: 'next', reviewId: row.id, next: { ...next, profile: params.profile } };
}

export async function coachJob(
  env: Bindings,
  { instanceId, payload }: Readonly<WorkflowEvent<CoachParams>>,
  step: WorkflowStep,
) {
  const db = open(env);
  try {
    const answer = await step.do('write', WRITING, () => written(env, instanceId, payload));
    await step.do('store', STORING, () => kept(db, instanceId, answer));
  } catch (error) {
    await step.do('fail', STORING, async () => void (await finish(db, instanceId, 'failed')));
    throw error;
  }
}

export class CoachJob extends WorkflowEntrypoint<Bindings, CoachParams> {
  run(event: Readonly<WorkflowEvent<CoachParams>>, step: WorkflowStep) {
    return coachJob(this.env, event, step);
  }
}
