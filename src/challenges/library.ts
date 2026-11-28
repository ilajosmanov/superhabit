import { eq, inArray, ne } from 'drizzle-orm';
import { uuid } from 'expo';

import { arenaPick, sameWorkout } from './arena-match';
import type { LeaveReason } from './leave-reason';
import { runById, supersedes } from './library-view';
import { rests, versionOf } from './progress';
import { OURS, SUGGESTED_CHALLENGES, SUGGESTED_HISTORY } from './suggested';
import { userId } from '@/storage/account';
import { transact } from '@/storage/changes';
import { db, type Transaction } from '@/storage/database';
import { enqueue } from '@/storage/outbox';
import { challenges, challengeVersions, runs, sets } from '@/storage/schema';
import { addDays, today, type Day } from '@/lib/day';
import { readSets } from '@/workout/plan/logged-set';
import { withRests } from '@/workout/plan/schedule';
import {
  defineChallenge,
  readChallengePlan,
  storedPlan,
  type Challenge,
} from '@/workout/plan/plan';
import { warn } from '@/lib/log';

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

function write<T>(change: (tx: Transaction) => T): T | null {
  try {
    return transact(change);
  } catch (error) {
    warn('library', 'write failed', error);
    return null;
  }
}

const pinFor = (
  row: { owner: string; currentVersionId: string },
  plan: Pick<Challenge, 'schedule'>,
) => (row.owner !== OURS && !plan.schedule ? null : row.currentVersionId);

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
    pinnedVersionId: pinFor(challenge, plan),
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

export type ArenaRun = { arenaId: string; startsOn: Day; challenge: Challenge; picked?: string };

const arenaRunId = (arenaId: string, startsOn: Day, nth: number) =>
  uuid.v5(`reprepgo/arena/${arenaId}/${startsOn}/${nth}`, uuid.namespace.url);

const openArenaRuns = (tx: Transaction) =>
  tx.query.runs
    .findMany({ where: { groupChallengeId: { isNotNull: true }, endedOn: { isNull: true } } })
    .sync();

const endRun = (
  tx: Transaction,
  runId: string,
  leaveReason: LeaveReason | null = null,
  endedOn = today(),
) => {
  const end = { endedOn, endReason: 'left' as const, leaveReason };
  tx.update(runs).set(end).where(eq(runs.id, runId)).run();
  queue.leave(tx, runId, end);
};

export const leave = (runId: string, leaveReason: LeaveReason | null) =>
  write((tx) => {
    endRun(tx, runId, leaveReason);
    return runId;
  });

function startArenaRun(tx: Transaction, arena: ArenaRun, opened: readonly Run[]) {
  const { arenaId, startsOn, challenge } = arena;
  const open = opened.find((run) => run.groupChallengeId === arenaId);
  if (open && open.startedOn >= startsOn) return;
  if (open) endRun(tx, open.id);
  let nth = 0;
  while (tx.query.runs.findFirst({ where: { id: arenaRunId(arenaId, startsOn, nth) } }).sync()) {
    nth += 1;
  }
  const runId = arenaRunId(arenaId, startsOn, nth);
  const kept =
    open?.pinnedVersionId &&
    tx.query.challengeVersions.findFirst({ where: { id: open.pinnedVersionId } }).sync();
  const played =
    open && kept && sameWorkout(kept, challenge)
      ? { challengeId: open.challengeId, versionId: kept.id }
      : arenaChallengeOf(tx, arena, runId);
  const run = {
    id: runId,
    challengeId: played.challengeId,
    pinnedVersionId: played.versionId,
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
      if (run.startedOn > today()) endRun(tx, run.id);
      else detach(tx, run);
    }
    for (const arena of kept) if (owns(arena.arenaId)) startArenaRun(tx, arena, opened);
    for (const arena of openArenaRuns(tx)) {
      const days = arena.pinnedVersionId ? versionDays(tx, arena.pinnedVersionId) : 0;
      if (arena.groupChallengeId === null || !owns(arena.groupChallengeId)) continue;
      const waiting = arena.startedOn > today();
      const untrained = (run: Run) =>
        !tx.query.workouts.findFirst({ where: { runId: run.id } }).sync();
      const ends = (run: Run) =>
        supersedes(arena, days, run, today()) || (waiting && untrained(run));
      for (const run of goingOn(tx, arena.challengeId, ends)) {
        endRun(tx, run.id, null, untrained(run) ? addDays(today(), -1) : today());
      }
    }
  });

const versionDays = (tx: Transaction, id: string) =>
  tx.query.challengeVersions.findFirst({ where: { id } }).sync()?.days ?? 0;

function detach(tx: Transaction, run: Run) {
  const row = tx.query.challenges
    .findFirst({ where: { id: run.challengeId }, with: { current: true } })
    .sync();
  const plan =
    row?.current && readChallengePlan(row.current.plan, row.current.days, row.current.dailyTotal);
  const pinnedVersionId = row && plan && pinFor(row, plan) === null ? null : run.pinnedVersionId;
  tx.update(runs).set({ groupChallengeId: null, pinnedVersionId }).where(eq(runs.id, run.id)).run();
}

function goingOn(tx: Transaction, challengeId: string, only = (_run: Run) => true) {
  const row = tx.query.challenges.findFirst({ where: { id: challengeId } }).sync();
  const versions = versionsOf(tx, challengeId);
  const kept = versions.map((v) => ({
    id: v.id,
    number: v.number,
    rests: rests(readChallengePlan(v.plan, v.days, v.dailyTotal)),
  }));
  const over = (run: Run) => {
    const followed = row && versionOf(run, row, kept);
    const version = versions.find(({ id }) => id === followed);
    return !!version && !version.restartOnMiss && addDays(run.startedOn, version.days) <= today();
  };
  const open = tx.query.runs
    .findMany({
      where: { challengeId, groupChallengeId: { isNull: true }, endedOn: { isNull: true } },
    })
    .sync()
    .filter((run) => only(run) && !over(run));
  return open.filter((run) => {
    const workouts = tx.query.workouts.findMany({ where: { runId: run.id } }).sync();
    const ids = workouts.map(({ id }) => id);
    const library = {
      challenges: row ? [row] : [],
      versions,
      runs: [run],
      workouts,
      sets: readSets(tx.select().from(sets).where(inArray(sets.workoutId, ids)).all()),
    };
    return runById(library, run.id, today()) !== null;
  });
}

export const leaveArena = (arenaId: string) => keepArenaRuns([], (id) => id === arenaId);

function insertChallenge(
  tx: Transaction,
  challenge: Challenge,
  origin: 'coach' | null = null,
  id = uuid.v4(),
  versionId = uuid.v4(),
) {
  const version = versionRow(id, versionId, 1, challenge);
  const row = {
    id,
    owner: userId(),
    visibility: 'private' as const,
    currentVersionId: version.id,
    origin,
  };
  tx.insert(challenges).values(row).run();
  tx.insert(challengeVersions).values(version).run();
  queue.create(tx, row, version);
  return row;
}

function arenaChallengeOf(tx: Transaction, { challenge, picked }: ArenaRun, runId: string) {
  const same = tx.query.challenges
    .findMany({
      where: { retiredAt: { isNull: true } },
      with: { current: true },
      orderBy: { id: 'asc' },
    })
    .sync()
    .filter(({ current }) => current && sameWorkout(current, challenge));
  const trained = (challengeId: string) =>
    tx.query.runs
      .findMany({ where: { challengeId, startedOn: { lte: today() } } })
      .sync()
      .reduce((last, run) => (run.startedOn > last ? run.startedOn : last), '');
  const found = arenaPick(
    same,
    picked,
    (challengeId) => goingOn(tx, challengeId).some(({ startedOn }) => startedOn <= today()),
    trained,
  );
  const id = uuid.v5(`${runId}/challenge`, uuid.namespace.url);
  const made =
    found ??
    (tx.query.challenges.findFirst({ where: { id } }).sync()
      ? insertChallenge(tx, challenge)
      : insertChallenge(tx, challenge, null, id, uuid.v5(`${id}/version`, uuid.namespace.url)));
  return { challengeId: made.id, versionId: made.currentVersionId };
}

export const create = (challenge: Challenge, origin?: 'coach', start?: Day) =>
  write((tx) => {
    const { id } = insertChallenge(tx, challenge, origin);
    joinIn(tx, id, start);
    return id;
  });

export const saveUnstarted = (challenge: Challenge) =>
  write((tx) => insertChallenge(tx, challenge).id);

function addVersion(tx: Transaction, challengeId: string, challenge: Challenge) {
  const number = Math.max(0, ...versionsOf(tx, challengeId).map((v) => v.number)) + 1;
  const version = versionRow(challengeId, uuid.v4(), number, challenge);
  tx.insert(challengeVersions).values(version).run();
  tx.update(challenges)
    .set({ currentVersionId: version.id })
    .where(eq(challenges.id, challengeId))
    .run();
  queue.edit(tx, challengeId, version);
  return version.id;
}

export const edit = (challengeId: string, challenge: Challenge) =>
  write((tx) => {
    const row = tx.query.challenges.findFirst({ where: { id: challengeId } }).sync();
    if (!row || row.owner === OURS) throw new Error(`${challengeId} isn't yours to edit`);
    if (row.retiredAt !== null) throw new Error(`${challengeId} is archived`);
    return addVersion(tx, challengeId, challenge);
  });

function rested(tx: Transaction, challengeId: string, schedule: Challenge['schedule']) {
  const row = tx.query.challenges
    .findFirst({ where: { id: challengeId }, with: { current: true } })
    .sync();
  const plan =
    row?.current && readChallengePlan(row.current.plan, row.current.days, row.current.dailyTotal);
  if (!row?.current || !plan) throw new Error(`Can't run ${challengeId}: update the app`);
  if (row.retiredAt !== null) throw new Error(`${challengeId} is archived`);
  const { name, days, dailyTotal, restartOnMiss } = row.current;
  const now = { name, days, dailyTotal, restartOnMiss, ...plan };
  const next = withRests(now, schedule);
  if (next === now) return challengeId;
  if (row.owner === OURS) return insertChallenge(tx, next).id;
  addVersion(tx, challengeId, next);
  return challengeId;
}

export const applyRests = (challengeId: string, schedule: Challenge['schedule']) =>
  write((tx) => rested(tx, challengeId, schedule));

export const startRun = (challengeId: string, schedule: Challenge['schedule'], start: Day) =>
  write((tx) => {
    const on = rested(tx, challengeId, schedule);
    return { challengeId: on, runId: joinIn(tx, on, start) };
  });

export const archive = (challengeId: string) =>
  write((tx) => {
    const row = tx.query.challenges.findFirst({ where: { id: challengeId } }).sync();
    if (!row || row.owner === OURS) throw new Error(`${challengeId} isn't yours to archive`);
    if (row.retiredAt !== null) return challengeId;
    const playing = tx.query.runs
      .findFirst({
        where: { challengeId, groupChallengeId: { isNotNull: true }, endedOn: { isNull: true } },
      })
      .sync();
    if (playing) throw new Error(`${challengeId} is in an arena`);
    const retiredAt = Date.now();
    tx.update(challenges).set({ retiredAt }).where(eq(challenges.id, challengeId)).run();
    queue.archive(tx, challengeId, retiredAt);
    return challengeId;
  });
