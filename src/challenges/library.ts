import { eq, ne } from 'drizzle-orm';
import { uuid } from 'expo';

import { OURS, SUGGESTED_CHALLENGES, SUGGESTED_HISTORY } from './suggested';
import { userId } from '@/storage/account';
import { transact } from '@/storage/changes';
import { db, type Transaction } from '@/storage/database';
import { enqueue } from '@/storage/outbox';
import { challenges, challengeVersions, runs } from '@/storage/schema';
import { today } from '@/lib/day';
import {
  defineChallenge,
  readChallengePlan,
  storedPlan,
  type Challenge,
} from '@/workout/plan/plan';

/** Whole tables, for the library kept in memory (`library-snapshot.ts`). */
export const challengeRows = () => db().query.challenges.findMany();
export const versionRows = () => db().query.challengeVersions.findMany();
export const runRows = () => db().query.runs.findMany();

/** A challenge's content as a version row; versions are only ever added. */
const versionRow = (challengeId: string, id: string, number: number, challenge: Challenge) => ({
  id,
  challengeId,
  number,
  name: challenge.name,
  days: challenge.days,
  dailyTotal: challenge.dailyTotal,
  restartOnMiss: challenge.restartOnMiss,
  plan: storedPlan(defineChallenge(challenge)),
  createdAt: Date.now(),
});

const versionsOf = (tx: Transaction, challengeId: string) =>
  tx.query.challengeVersions.findMany({ where: { challengeId } }).sync();

/**
 * Ours into the database at every start: a missing challenge or version is added and made current.
 * Running it again changes nothing. Not queued for the server: it ships them itself.
 */
export function seed() {
  transact((tx) => {
    for (const { id, versionId, challenge } of SUGGESTED_CHALLENGES) {
      tx.insert(challenges)
        .values({ id, owner: OURS, visibility: 'public', currentVersionId: versionId })
        .onConflictDoNothing()
        .run();
      for (const entry of [
        ...SUGGESTED_HISTORY.filter((entry) => entry.id === id),
        { id, versionId, challenge },
      ]) {
        const versions = versionsOf(tx, id);
        if (!versions.some((version) => version.id === entry.versionId)) {
          tx.insert(challengeVersions)
            .values(versionRow(id, entry.versionId, versions.length + 1, entry.challenge))
            .run();
        }
      }
      tx.update(challenges).set({ currentVersionId: versionId }).where(eq(challenges.id, id)).run();
    }
  });
}

// Every change below is one transaction with its outbox row, and returns null, with nothing written,
// when the phone can't write it. Each returns the id it wrote, already in the library kept in memory.
function write(change: (tx: Transaction) => string): string | null {
  try {
    return transact(change);
  } catch (error) {
    console.warn('[library] write failed', error);
    return null;
  }
}

/**
 * A run from today. Our challenge is pinned to its version now; yours follows edits.
 * A version this app can't run (from a newer app) can't be joined.
 */
function joinIn(tx: Transaction, challengeId: string) {
  const challenge = tx.query.challenges
    .findFirst({ where: { id: challengeId }, with: { current: true } })
    .sync();
  if (!challenge) throw new Error(`No challenge ${challengeId}`);
  if (challenge.retiredAt !== null) throw new Error(`${challengeId} is archived`);
  const plan = readChallengePlan(
    challenge.current?.plan,
    challenge.current?.days ?? 0,
    challenge.current?.dailyTotal ?? false,
  );
  if (!plan) throw new Error(`Can't run ${challengeId}: update the app`);
  const run = {
    id: uuid.v4(),
    challengeId,
    pinnedVersionId: challenge.owner !== OURS && !plan.schedule ? null : challenge.currentVersionId,
    groupChallengeId: null,
    startedOn: today(),
    endedOn: null,
    endReason: null,
  };
  tx.insert(runs).values(run).run();
  queue.join(tx, run);
  return run.id;
}

type Run = typeof runs.$inferSelect;
type Version = typeof challengeVersions.$inferInsert;
type NewChallenge = Pick<
  typeof challenges.$inferSelect,
  'id' | 'owner' | 'visibility' | 'currentVersionId'
>;

/** The library's changes as the server keeps them: each written here and queued again (`queueAllLibrary`). */
const queue = {
  join: (tx: Transaction, run: Run) =>
    enqueue(tx, { entity: 'run', entityId: run.id, op: 'join', data: run }),
  leave: (
    tx: Transaction,
    runId: string,
    { endedOn, endReason }: Pick<Run, 'endedOn' | 'endReason'>,
  ) => enqueue(tx, { entity: 'run', entityId: runId, op: 'leave', data: { endedOn, endReason } }),
  create: (tx: Transaction, row: NewChallenge, version: Version) => {
    const { id, owner, visibility, currentVersionId } = row;
    const data = { id, owner, visibility, currentVersionId, version };
    enqueue(tx, { entity: 'challenge', entityId: id, op: 'create', data });
  },
  edit: (tx: Transaction, challengeId: string, version: Version) =>
    enqueue(tx, { entity: 'challenge', entityId: challengeId, op: 'edit', data: { version } }),
  archive: (tx: Transaction, challengeId: string, retiredAt: number) =>
    enqueue(tx, { entity: 'challenge', entityId: challengeId, op: 'archive', data: { retiredAt } }),
};

/**
 * Your challenges and every run, queued again as they were made (create, edits, archive; join, leave) for
 * an account whose server has none of them (`bootstrap/start-over`).
 */
export function queueAllLibrary(tx: Transaction) {
  for (const challenge of tx.select().from(challenges).where(ne(challenges.owner, OURS)).all()) {
    const [first, ...later] = versionsOf(tx, challenge.id).sort((a, b) => a.number - b.number);
    if (!first) continue;
    queue.create(tx, { ...challenge, currentVersionId: first.id }, first);
    for (const version of later) queue.edit(tx, challenge.id, version);
    if (challenge.retiredAt !== null) queue.archive(tx, challenge.id, challenge.retiredAt);
  }
  for (const run of tx.select().from(runs).all()) {
    queue.join(tx, { ...run, endedOn: null, endReason: null });
    if (run.endedOn !== null) queue.leave(tx, run.id, run);
  }
}

/** Join from today; joining again starts another run beside the first. The new run's id. */
export const join = (challengeId: string) => write((tx) => joinIn(tx, challengeId));

/** Stop a run today. Its days stay. */
export const leave = (runId: string) =>
  write((tx) => {
    const end = { endedOn: today(), endReason: 'left' as const };
    tx.update(runs).set(end).where(eq(runs.id, runId)).run();
    queue.leave(tx, runId, end);
    return runId;
  });

/** A challenge you made, private, joined from today. Its id. */
export const create = (challenge: Challenge) =>
  write((tx) => {
    const id = uuid.v4();
    const version = versionRow(id, uuid.v4(), 1, challenge);
    const row = {
      id,
      owner: userId(),
      visibility: 'private' as const,
      currentVersionId: version.id,
    };
    tx.insert(challenges).values(row).run();
    tx.insert(challengeVersions).values(version).run();
    queue.create(tx, row, version);
    joinIn(tx, id);
    return id;
  });

/**
 * New content for a challenge you made: a new version, current from now; runs that follow it see it next
 * workout. Ours can't be edited.
 */
export const edit = (challengeId: string, challenge: Challenge) =>
  write((tx) => {
    const row = tx.query.challenges.findFirst({ where: { id: challengeId } }).sync();
    if (!row || row.owner === OURS) throw new Error(`${challengeId} isn't yours to edit`);
    if (row.retiredAt !== null) throw new Error(`${challengeId} is archived`);
    const versions = versionsOf(tx, challengeId);
    if (
      challenge.schedule &&
      versions.some((v) => !readChallengePlan(v.plan, v.days, v.dailyTotal)?.schedule)
    ) {
      throw new Error('Create a new challenge to add a calendar to a daily plan');
    }
    const number = Math.max(0, ...versions.map((v) => v.number)) + 1;
    const version = versionRow(challengeId, uuid.v4(), number, challenge);
    tx.insert(challengeVersions).values(version).run();
    tx.update(challenges)
      .set({ currentVersionId: version.id })
      .where(eq(challenges.id, challengeId))
      .run();
    queue.edit(tx, challengeId, version);
    return version.id;
  });

/** Permanently archive your challenge. Its runs and workouts stay as history. */
export const archive = (challengeId: string) =>
  write((tx) => {
    const row = tx.query.challenges.findFirst({ where: { id: challengeId } }).sync();
    if (!row || row.owner === OURS) throw new Error(`${challengeId} isn't yours to archive`);
    if (row.retiredAt !== null) return challengeId;
    const retiredAt = Date.now();
    tx.update(challenges).set({ retiredAt }).where(eq(challenges.id, challengeId)).run();
    queue.archive(tx, challengeId, retiredAt);
    return challengeId;
  });
