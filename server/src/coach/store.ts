import { and, desc, eq, gte, inArray, lt, or, sql } from 'drizzle-orm';

import type { Db } from '../db/db';
import { challenges, challengeVersions, coachReviews, runs, sets, workouts } from '../db/schema';
import type { Bindings } from '../env';
import { digest, type Training } from './digest';
import { lookedBack, readBefore } from './prompt';
import { coachModel, writeNext, writeReview } from './write';
import { unitOf } from '@/challenges/builder';
import { held } from '@/coach/held';
import type { History } from '@/coach/history';
import { MIN_TRAINED_DAYS, monthSchema, WINDOW, type Month } from '@/coach/month';
import type { Profile } from '@/coach/profile';
import { readReport, type Report } from '@/coach/report';
import { isExerciseId } from '@/exercises/registry';
import { addDays } from '@/lib/day';

const DAILY_REVIEWS = 5;
const NEXTS_A_REVIEW = 5;

export const utcToday = () => new Date().toISOString().slice(0, 10);

async function trainingOf(db: Db, userId: string, from: string): Promise<Training> {
  const recent = and(eq(workouts.userId, userId), gte(workouts.day, from));
  const challengeOfRun = and(
    eq(challenges.userId, runs.userId),
    eq(challenges.id, runs.challengeId),
  );
  const runVersion = sql<string>`coalesce(${runs.pinnedVersionId}, ${challenges.currentVersionId})`;
  const [ran, versions, trained, done] = await Promise.all([
    db
      .select({
        id: runs.id,
        startedOn: runs.startedOn,
        endedOn: runs.endedOn,
        endReason: runs.endReason,
        leaveReason: runs.leaveReason,
        pinnedVersionId: runs.pinnedVersionId,
        currentVersionId: challenges.currentVersionId,
      })
      .from(runs)
      .leftJoin(challenges, challengeOfRun)
      .where(eq(runs.userId, userId)),
    db
      .select({
        id: challengeVersions.id,
        name: challengeVersions.name,
        days: challengeVersions.days,
        dailyTotal: challengeVersions.dailyTotal,
        plan: challengeVersions.plan,
      })
      .from(challengeVersions)
      .where(
        and(
          eq(challengeVersions.userId, userId),
          or(
            inArray(
              challengeVersions.id,
              db.select({ id: workouts.versionId }).from(workouts).where(recent),
            ),
            inArray(
              challengeVersions.id,
              db
                .select({ id: runVersion })
                .from(runs)
                .leftJoin(challenges, challengeOfRun)
                .where(
                  and(
                    eq(runs.userId, userId),
                    or(gte(runs.startedOn, from), gte(runs.endedOn, from)),
                  ),
                ),
            ),
          ),
        ),
      ),
    db
      .select({
        id: workouts.id,
        runId: workouts.runId,
        versionId: workouts.versionId,
        day: workouts.day,
        effort: workouts.effort,
      })
      .from(workouts)
      .where(recent),
    db
      .select({
        workoutId: sets.workoutId,
        exercise: sets.exercise,
        goal: sets.goal,
        reps: sets.reps,
        noReps: sets.noReps,
        heldMs: sets.heldMs,
        attempts: sets.attempts,
      })
      .from(sets)
      .innerJoin(workouts, and(eq(workouts.userId, sets.userId), eq(workouts.id, sets.workoutId)))
      .where(recent)
      .orderBy(sets.startedAt, sets.planStep),
  ]);
  return { runs: ran, versions, workouts: trained, sets: done };
}

const kept = {
  id: coachReviews.id,
  writtenOn: coachReviews.writtenOn,
  month: coachReviews.month,
  review: coachReviews.review,
  next: coachReviews.next,
};

const latestRow = (db: Db, userId: string, below?: number) =>
  db
    .select(kept)
    .from(coachReviews)
    .where(
      and(
        eq(coachReviews.userId, userId),
        below === undefined ? undefined : lt(coachReviews.id, below),
      ),
    )
    .orderBy(desc(coachReviews.id))
    .limit(1)
    .then(([row]) => row);

export async function latestReport(db: Db, userId: string): Promise<Report | null> {
  const row = await latestRow(db, userId);
  return row ? readReport(row) : null;
}

export async function storedReport(db: Db, userId: string, id: number): Promise<Report | null> {
  const [row] = await db
    .select(kept)
    .from(coachReviews)
    .where(and(eq(coachReviews.userId, userId), eq(coachReviews.id, id)));
  return row ? readReport(row) : null;
}

const monthAfter = (month: string) => addDays(`${month}-28`, 4).slice(0, 7);

export async function history(db: Db, userId: string): Promise<History> {
  const month = sql<string>`substr(${workouts.day}, 1, 7)`;
  const setOfWorkout = and(eq(workouts.userId, sets.userId), eq(workouts.id, sets.workoutId));
  const goal = (path: string) => sql`json_extract(${sets.goal}, ${path})`;
  const limit = sql<number>`max(${goal('$.type')} = 'max' or (coalesce(${challengeVersions.dailyTotal}, 0) = 0 and ((${goal('$.type')} = 'reps' and ${sets.reps} < ${goal('$.n')}) or (${goal('$.type')} = 'seconds' and ${sets.heldMs} < ${goal('$.n')} * 1000))))`;
  const [done, trained, written] = await Promise.all([
    db
      .select({
        month,
        exercise: sets.exercise,
        reps: sql<number>`sum(${sets.reps})`,
        seconds: sql<number>`sum(${sets.heldMs} / 1000)`,
        mostReps: sql<number>`max(${sets.reps})`,
        mostSeconds: sql<number>`max(${sets.heldMs} / 1000)`,
        limit,
      })
      .from(sets)
      .innerJoin(workouts, setOfWorkout)
      .leftJoin(
        challengeVersions,
        and(
          eq(challengeVersions.userId, workouts.userId),
          eq(challengeVersions.id, workouts.versionId),
        ),
      )
      .where(eq(sets.userId, userId))
      .groupBy(month, sets.exercise)
      .orderBy(sets.exercise),
    db
      .select({
        month,
        trainedDays: sql<number>`count(distinct ${workouts.day})`,
        workouts: sql<number>`count(distinct ${workouts.id})`,
      })
      .from(workouts)
      .innerJoin(sets, setOfWorkout)
      .where(eq(workouts.userId, userId))
      .groupBy(month)
      .orderBy(month),
    db
      .select(kept)
      .from(coachReviews)
      .where(eq(coachReviews.userId, userId))
      .orderBy(desc(coachReviews.id)),
  ]);
  const byMonth = Map.groupBy(done, (row) => row.month);
  const days = new Map(trained.map((row) => [row.month, row]));
  const thisMonth = utcToday().slice(0, 7);
  const lastTrained = trained.at(-1)?.month ?? thisMonth;
  const end = lastTrained > thisMonth ? lastTrained : thisMonth;
  const months: History['months'] = [];
  const marks = new Map<string, number>();
  for (let at = trained[0]?.month; at !== undefined && at <= end; at = monthAfter(at)) {
    const rows = (byMonth.get(at) ?? []).flatMap(({ exercise, ...row }) =>
      isExerciseId(exercise) ? [{ ...row, exercise, hold: unitOf(exercise) === 'seconds' }] : [],
    );
    months.push({
      month: at,
      trainedDays: days.get(at)?.trainedDays ?? 0,
      workouts: days.get(at)?.workouts ?? 0,
      reps: rows.reduce((sum, row) => sum + (row.hold ? 0 : row.reps), 0),
      heldSeconds: rows.reduce((sum, row) => sum + (row.hold ? row.seconds : 0), 0),
      exercises: rows.map(({ exercise, hold, mostReps, mostSeconds, limit }) => {
        const best = held(hold ? mostSeconds : mostReps, marks.get(exercise) ?? null, limit === 1);
        marks.set(exercise, best);
        return { exercise, unit: unitOf(exercise), best };
      }),
    });
  }
  return {
    months,
    reviews: written.flatMap((row) => {
      const report = readReport(row);
      return report
        ? [
            {
              id: String(row.id),
              writtenOn: report.writtenOn,
              trainedDays: report.month.trainedDays,
              focus: report.review.focus,
            },
          ]
        : [];
    }),
  };
}

type Monthly = { kind: 'month'; month: Month } | { kind: 'too few days'; trainedDays: number };

export async function month(db: Db, userId: string, today: string): Promise<Monthly> {
  const counted = await monthOf(db, userId, today);
  return counted.trainedDays < MIN_TRAINED_DAYS
    ? { kind: 'too few days', trainedDays: counted.trainedDays }
    : { kind: 'month', month: monthSchema.parse(counted) };
}

type Asked =
  | { kind: 'written'; report: Report }
  | { kind: 'refused' }
  | { kind: 'too few days'; trainedDays: number }
  | { kind: 'daily limit' };

const monthOf = async (db: Db, userId: string, today: string) =>
  digest(await trainingOf(db, userId, addDays(today, 1 - 2 * WINDOW)), today);

export async function review(env: Bindings, db: Db, userId: string, today: string): Promise<Asked> {
  // shortcut: only stored reviews count and the count is read before the model call, so refused answers and parallel asks go past 5 a day (each a model call); count asks in their own table if the bill shows it.
  const written = await db.$count(
    coachReviews,
    and(eq(coachReviews.userId, userId), gte(coachReviews.createdAt, Date.parse(utcToday()))),
  );
  if (written >= DAILY_REVIEWS) return { kind: 'daily limit' };
  const [month, last] = await Promise.all([monthOf(db, userId, today), latestRow(db, userId)]);
  if (month.trainedDays < MIN_TRAINED_DAYS)
    return { kind: 'too few days', trainedDays: month.trainedDays };
  const answer = await writeReview(coachModel(env.OPENCODE_API_KEY), {
    month,
    before: readBefore(last),
  });
  if (!answer) return { kind: 'refused' };
  const report = { writtenOn: today, month, review: answer, next: null };
  await db.insert(coachReviews).values({ userId, ...report, createdAt: Date.now() });
  return { kind: 'written', report };
}

type Planned =
  | { kind: 'written'; report: Report }
  | { kind: 'refused' }
  | { kind: 'no review' }
  | { kind: 'limit' };

export async function next(
  env: Bindings,
  db: Db,
  userId: string,
  profile: Profile,
): Promise<Planned> {
  const row = await latestRow(db, userId);
  const shown = row && readReport(row);
  if (!row || !shown) return { kind: 'no review' };
  const [counted] = await db
    .update(coachReviews)
    .set({ nextAsked: sql`${coachReviews.nextAsked} + 1` })
    .where(and(eq(coachReviews.id, row.id), lt(coachReviews.nextAsked, NEXTS_A_REVIEW)))
    .returning({ id: coachReviews.id });
  if (!counted) return { kind: 'limit' };
  const [month, last] = await Promise.all([
    monthOf(db, userId, shown.writtenOn),
    latestRow(db, userId, row.id),
  ]);
  const answer = await writeNext(coachModel(env.OPENCODE_API_KEY), {
    month: { ...month, trainedByWeekday: shown.month.trainedByWeekday },
    profile,
    review: lookedBack(shown.review),
    before: readBefore(last),
  });
  if (!answer) return { kind: 'refused' };
  const planned = { ...answer, profile };
  await db.update(coachReviews).set({ next: planned }).where(eq(coachReviews.id, row.id));
  return { kind: 'written', report: { ...shown, next: planned } };
}
