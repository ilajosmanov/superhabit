import { eq, ne } from 'drizzle-orm';
import { uuid } from 'expo';

import type { LeaveReason } from './leave-reason';
import { OURS, SUGGESTED_CHALLENGES, SUGGESTED_HISTORY } from './suggested';
import { userId } from '@/storage/account';
import { transact } from '@/storage/changes';
import { db, type Transaction } from '@/storage/database';
import { enqueue } from '@/storage/outbox';
import { challenges, challengeVersions, runs } from '@/storage/schema';
import { today, type Day } from '@/lib/day';
import {
  defineChallenge,
  readChallengePlan,
  storedPlan,
  type Challenge,
} from '@/workout/plan/plan';

export const challengeRows = () => db().query.challenges.findMany();
export const versionRows = () => db().query.challengeVersions.findMany();
export const runRows = () => db().query.runs.findMany();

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

function write(change: (tx: Transaction) => string): string | null {
  try {
    return transact(change);
  } catch (error) {
    console.warn('[library] write failed', error);
    return null;
  }
}

function joinIn(tx: Transaction, challengeId: string, start: Day = today()) {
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
    startedOn: start,
    endedOn: null,
    endReason: null,
    leaveReason: null,
  };
  tx.insert(runs).values(run).run();
  queue.join(tx, run);
  return run.id;
}

type Run = typeof runs.$inferSelect;
type Version = typeof challengeVersions.$inferInsert;
type NewChallenge = Pick<
  typeof challenges.$inferSelect,
  'id' | 'owner' | 'visibility' | 'currentVersionId' | 'origin'
>;

const queue = {
  join: (tx: Transaction, run: Run) =>
    enqueue(tx, { entity: 'run', entityId: run.id, op: 'join', data: run }),
  leave: (
    tx: Transaction,
    runId: string,
    { endedOn, endReason, leaveReason }: Pick<Run, 'endedOn' | 'endReason' | 'leaveReason'>,
  ) =>
    enqueue(tx, {
      entity: 'run',
      entityId: runId,
      op: 'leave',
      data: { endedOn, endReason, leaveReason },
    }),
  create: (tx: Transaction, row: NewChallenge, version: Version) => {
    const { id, owner, visibility, currentVersionId, origin } = row;
    const data = { id, owner, visibility, currentVersionId, origin, version };
    enqueue(tx, { entity: 'challenge', entityId: id, op: 'create', data });
  },
  edit: (tx: Transaction, challengeId: string, version: Version) =>
    enqueue(tx, { entity: 'challenge', entityId: challengeId, op: 'edit', data: { version } }),
  archive: (tx: Transaction, challengeId: string, retiredAt: number) =>
    enqueue(tx, { entity: 'challenge', entityId: challengeId, op: 'archive', data: { retiredAt } }),
};

export function queueAllLibrary(tx: Transaction) {
  for (const challenge of tx.select().from(challenges).where(ne(challenges.owner, OURS)).all()) {
    const [first, ...later] = versionsOf(tx, challenge.id).sort((a, b) => a.number - b.number);
    if (!first) continue;
    queue.create(tx, { ...challenge, currentVersionId: first.id }, first);
    for (const version of later) queue.edit(tx, challenge.id, version);
    if (challenge.retiredAt !== null) queue.archive(tx, challenge.id, challenge.retiredAt);
  }
  for (const run of tx.select().from(runs).all()) {
    queue.join(tx, { ...run, endedOn: null, endReason: null, leaveReason: null });
    if (run.endedOn !== null) queue.leave(tx, run.id, run);
  }
}

export const join = (challengeId: string, start?: Day) =>
  write((tx) => joinIn(tx, challengeId, start));

export type ArenaRun = { arenaId: string; startsOn: Day; challenge: Challenge };

const arenaRunId = (arenaId: string, startsOn: Day, nth: number) =>
  uuid.v5(`reprepgo/arena/${arenaId}/${startsOn}/${nth}`, uuid.namespace.url);

const openArenaRuns = (tx: Transaction) =>
  tx.query.runs
    .findMany({ where: { groupChallengeId: { isNotNull: true }, endedOn: { isNull: true } } })
    .sync();

const endRun = (tx: Transaction, runId: string, leaveReason: LeaveReason | null = null) => {
  const end = { endedOn: today(), endReason: 'left' as const, leaveReason };
  tx.update(runs).set(end).where(eq(runs.id, runId)).run();
  queue.leave(tx, runId, end);
};

export const leave = (runId: string, leaveReason: LeaveReason | null) =>
  write((tx) => {
    endRun(tx, runId, leaveReason);
    return runId;
  });

function startArenaRun(
  tx: Transaction,
  { arenaId, startsOn, challenge }: ArenaRun,
  opened: readonly Run[],
) {
  const open = opened.find((run) => run.groupChallengeId === arenaId);
  if (open && open.startedOn >= startsOn) return;
  if (open) endRun(tx, open.id);
  let nth = 0;
  while (tx.query.runs.findFirst({ where: { id: arenaRunId(arenaId, startsOn, nth) } }).sync()) {
    nth += 1;
  }
  const runId = arenaRunId(arenaId, startsOn, nth);
  const id = uuid.v5(`${runId}/challenge`, uuid.namespace.url);
  const version = versionRow(id, uuid.v5(`${runId}/version`, uuid.namespace.url), 1, challenge);
  const row = {
    id,
    owner: userId(),
    visibility: 'private' as const,
    currentVersionId: version.id,
    origin: null,
  };
  tx.insert(challenges).values(row).run();
  tx.insert(challengeVersions).values(version).run();
  queue.create(tx, row, version);
  const run = {
    id: runId,
    challengeId: id,
    pinnedVersionId: version.id,
    groupChallengeId: arenaId,
    startedOn: startsOn,
    endedOn: null,
    endReason: null,
    leaveReason: null,
  };
  tx.insert(runs).values(run).run();
  queue.join(tx, run);
}

export const keepArenaRuns = (
  kept: readonly ArenaRun[],
  owns: (arenaId: string) => boolean = () => true,
) =>
  transact((tx) => {
    const keep = new Set(kept.map(({ arenaId }) => arenaId));
    const opened = openArenaRuns(tx);
    for (const run of opened) {
      const arenaId = run.groupChallengeId;
      if (arenaId === null || keep.has(arenaId) || !owns(arenaId)) continue;
      endRun(tx, run.id);
    }
    for (const arena of kept) if (owns(arena.arenaId)) startArenaRun(tx, arena, opened);
  });

export const leaveArena = (arenaId: string) => keepArenaRuns([], (id) => id === arenaId);

export const create = (challenge: Challenge, origin?: 'coach', start?: Day) =>
  write((tx) => {
    const id = uuid.v4();
    const version = versionRow(id, uuid.v4(), 1, challenge);
    const row = {
      id,
      owner: userId(),
      visibility: 'private' as const,
      currentVersionId: version.id,
      origin: origin ?? null,
    };
    tx.insert(challenges).values(row).run();
    tx.insert(challengeVersions).values(version).run();
    queue.create(tx, row, version);
    joinIn(tx, id, start);
    return id;
  });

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
