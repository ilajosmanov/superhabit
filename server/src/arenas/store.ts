import * as Sentry from '@sentry/cloudflare';
import type { SQLiteColumn } from 'drizzle-orm/sqlite-core';
import { and, between, eq, exists, getColumns, gte, isNull, lte, sql, type SQL } from 'drizzle-orm';

import {
  FACES,
  KARMA_PER_DAY,
  firstToday,
  lengthOf,
  MAX_LISTED,
  startOpen,
  type NewArena,
  type Refusal,
} from '@/arenas/contract';
import type { Version } from '@/challenges/progress';
import { addDays, type Day } from '@/lib/day';
import { readSets, type LoggedSet } from '@/workout/plan/logged-set';

import { inList, type Db } from '../db/db';
import { trainedSet } from '../sync/store';
import { arenaPeople, arenas, deletions, runs, sets, stakeRefunds, workouts } from '../db/schema';
import { nicknameOf, nicknamesOf } from '../nicknames/store';
import { aliasOf } from './aliases';
import {
  dayIn,
  inOn,
  joiningClosedEverywhere,
  joinOpen,
  judge,
  lastClosed,
  passed,
  phase,
  restOn,
  closedSomewhereBy,
  startedEverywhere,
  startedSomewhere,
  versionOf,
  type Member,
  type Proof,
  type Verdict,
} from './judge';
import { FIRST_SEASON, season } from './karma';

export type Reader = { userId: string; anonymous: boolean };

const SETTLE_PAGE = 100;
const ARENA_DAYS_PER_RUN = 30;
const HOUR_MS = 3_600_000;
const CLOCK_SKEW_MS = 10 * 60_000;

type ArenaRow = typeof arenas.$inferSelect;
type PersonRow = typeof arenaPeople.$inferSelect;
type Judged = { arena: ArenaRow; members: (PersonRow & Pick<Member, 'zone'>)[] };
type Evidence = {
  proofs: (Proof & { arenaId: string | null })[];
  sets: ReadonlyMap<string, readonly LoggedSet[]>;
};
export type Refused = Refusal | { problem: 'deleting' };

const refused = <P extends Refusal['problem']>(problem: P) => ({ problem });

const FIRST_DAY = `${FIRST_SEASON}-01`;
const paidOn = sql<Day | null>`case when ${arenas.endedOn} is null then null when ${arenas.cancelled} = 'organizer' then max(${arenas.endedOn}, ${arenaPeople.joinedOn}) else date(${arenas.endedOn}, '+2 days') end`;

const localDayStart = sql`unixepoch(${workouts.day}) * 1000 - ${workouts.tzOffsetMin} * 60000`;
const onTime = sql`${workouts.startedAt} >= ${localDayStart} and ${workouts.startedAt} < ${localDayStart} + ${24 * HOUR_MS} and max(${workouts.startedAt}, ${sets.startedAt}, ${sets.endedAt}) <= ${sets.receivedAt} + ${CLOCK_SKEW_MS} and ${sets.receivedAt} <= ${workouts.proofUntil}`;

export async function karmaOf(db: Db, userIds: readonly string[], today: Day) {
  const ids = [...new Set(userIds)];
  if (ids.length === 0) return new Map<string, never>();
  const [proven, entries, refunds] = await db.batch([
    db
      .selectDistinct({ userId: workouts.userId, on: workouts.day })
      .from(workouts)
      .where(
        and(
          inList(workouts.userId, ids),
          gte(workouts.day, FIRST_DAY),
          exists(
            db
              .select({ one: sql`1` })
              .from(sets)
              .where(
                and(
                  eq(sets.userId, workouts.userId),
                  eq(sets.workoutId, workouts.id),
                  trainedSet,
                  onTime,
                ),
              ),
          ),
        ),
      ),
    db
      .select({
        userId: arenaPeople.userId,
        arenaId: arenaPeople.arenaId,
        on: arenaPeople.joinedOn,
        stake: arenaPeople.stake,
        payout: arenaPeople.payout,
        paidOn,
        cancelled: arenas.cancelled,
      })
      .from(arenaPeople)
      .innerJoin(arenas, eq(arenas.id, arenaPeople.arenaId))
      .where(inList(arenaPeople.userId, ids)),
    db.select().from(stakeRefunds).where(inList(stakeRefunds.userId, ids)),
  ]);
  return new Map(
    ids.map((id) => {
      const own = entries.filter((e) => e.userId === id);
      const karma = season(
        proven.filter((r) => r.userId === id).map((r) => ({ on: r.on, karma: KARMA_PER_DAY })),
        [
          ...own.map((e) => ({
            on: e.on,
            stake: e.stake,
            paid:
              e.paidOn === null
                ? null
                : { on: e.paidOn, karma: e.payout ?? 0, atOnce: e.cancelled === 'organizer' },
          })),
          ...refunds
            .filter((r) => r.userId === id)
            .map((r) => ({
              on: r.stakedOn,
              stake: r.stake,
              paid: { on: r.refundedOn, karma: r.stake, atOnce: true },
            })),
        ],
        today,
      );
      const refunded = refunds.filter((r) => r.userId === id).length;
      const staked = `${own
        .map((e) => `${e.arenaId}/${e.on}/${e.stake}`)
        .toSorted()
        .join(',')}|${refunded}`;
      return [id, { ...karma, staked }];
    }),
  );
}

const stakedBy = (userId: string) =>
  sql`(select coalesce(group_concat(arena_id || '/' || joined_on || '/' || stake, ',' order by arena_id || '/' || joined_on || '/' || stake), '') from ${arenaPeople} where user_id = ${userId}) || '|' || (select count(*) from ${stakeRefunds} where user_id = ${userId})`;
const affords = (userId: string, karma: { free: number; staked: string | null }, stake: number) =>
  sql`${stakedBy(userId)} is ${karma.staked} and ${karma.free} >= ${stake} and not exists (select 1 from ${deletions} d where d.user_id = ${userId})`;
const stillOpen = (arenaId: string) =>
  sql`exists (select 1 from ${arenas} a where a.id = ${arenaId} and a.ended_on is null)`;

const NO_EVIDENCE: Evidence = { proofs: [], sets: new Map() };

async function evidenceOn(
  db: Db,
  arenaIds: readonly string[],
  from: Day,
  to: Day,
  people: SQL | undefined,
): Promise<Evidence> {
  if (arenaIds.length === 0) return NO_EVIDENCE;
  const inArena = and(
    eq(runs.userId, workouts.userId),
    eq(runs.id, workouts.runId),
    inList(runs.groupChallengeId, arenaIds),
  );
  const member = and(
    eq(arenaPeople.arenaId, runs.groupChallengeId),
    eq(arenaPeople.userId, runs.userId),
    people,
  );
  const [proofs, logged] = await db.batch([
    db
      .select({
        arenaId: runs.groupChallengeId,
        userId: workouts.userId,
        id: workouts.id,
        day: workouts.day,
        startedAt: workouts.startedAt,
      })
      .from(workouts)
      .innerJoin(runs, inArena)
      .innerJoin(arenaPeople, member)
      .where(between(workouts.day, from, to)),
    db
      .select({
        userId: sets.userId,
        id: sets.id,
        workoutId: sets.workoutId,
        planStep: sets.planStep,
        exercise: sets.exercise,
        goal: sets.goal,
        reps: sets.reps,
        heldMs: sets.heldMs,
        startedAt: sets.startedAt,
        endedAt: sets.endedAt,
      })
      .from(sets)
      .innerJoin(workouts, and(eq(workouts.userId, sets.userId), eq(workouts.id, sets.workoutId)))
      .innerJoin(runs, inArena)
      .innerJoin(arenaPeople, member)
      .where(and(between(workouts.day, from, to), onTime)),
  ]);
  return {
    proofs: proofs.map((p) => ({ ...p, id: `${p.userId}/${p.id}` })),
    sets: readSets(logged.map((s) => ({ ...s, workoutId: `${s.userId}/${s.workoutId}` }))),
  };
}

const evidenceOf = (db: Db, arenaId: string, from: Day, to: Day, userIds: readonly string[]) =>
  evidenceOn(db, [arenaId], from, to, inList(arenaPeople.userId, userIds));

const latestWorkout = <T>(column: SQLiteColumn) =>
  sql<T | null>`(select ${column} from ${workouts} where ${workouts.userId} = ${arenaPeople.userId} order by ${workouts.startedAt} desc limit 1)`;

async function judgedOf(db: Db, arenaIds: readonly string[]): Promise<Judged[]> {
  if (arenaIds.length === 0) return [];
  const [rows, people] = await db.batch([
    db.select().from(arenas).where(inList(arenas.id, arenaIds)),
    db
      .select({
        ...getColumns(arenaPeople),
        tz: latestWorkout<string>(workouts.tz),
        tzOffsetMin: latestWorkout<number>(workouts.tzOffsetMin),
      })
      .from(arenaPeople)
      .where(inList(arenaPeople.arenaId, arenaIds)),
  ]);
  // shortcut: a member's zone is the one their latest workout came from, so a trip west without a new workout can put them out before their real local noon; have the phone send its zone with each request if that bites.
  const members = people.map(({ tz, tzOffsetMin, ...person }) => ({
    ...person,
    zone: tz === null || tzOffsetMin === null ? null : { tz, offsetMin: tzOffsetMin },
  }));
  return rows.map((arena) => ({ arena, members: members.filter((p) => p.arenaId === arena.id) }));
}

function applied({ arena, members }: Judged, verdict: Verdict): Judged {
  const { judgedThrough, outDays, end } = verdict;
  const finished = end && {
    endedOn: end.endedOn,
    cancelled: end.cancelled ? ('tooFew' as const) : null,
    winners: end.winners,
  };
  return {
    arena: { ...arena, judgedThrough, ...finished },
    members: members.map((m) => {
      const outDay = outDays.get(m.userId) ?? null;
      return { ...m, outDay, payout: end?.payouts.get(m.userId) ?? m.payout };
    }),
  };
}

const rosterIs = (arenaId: string, members: readonly PersonRow[]) =>
  sql`(select count(*) from ${arenaPeople} r where r.arena_id = ${arenaId}) = ${members.length} and not exists (select 1 from ${arenaPeople} r left join json_each(${JSON.stringify(Object.fromEntries(members.map((m) => [m.userId, [m.outDay, m.payout, m.stake]])))}) j on j.key = r.user_id where r.arena_id = ${arenaId} and (j.key is null or r.out_day is not j.value ->> 0 or r.payout is not j.value ->> 1 or r.stake is not j.value ->> 2))`;

async function committed(db: Db, before: Judged, after: Judged) {
  const { id, judgedThrough } = before.arena;
  const changed = after.members.filter((m, i) => {
    const was = before.members[i];
    return m.outDay !== was?.outDay || m.payout !== was.payout;
  });
  const people = Object.fromEntries(changed.map((m) => [m.userId, [m.outDay, m.payout]]));
  const arena = db.run(
    sql`update ${arenas} set judged_through = ${after.arena.judgedThrough}, ended_on = ${after.arena.endedOn}, cancelled = ${after.arena.cancelled}, winners = ${after.arena.winners} where id = ${id} and ended_on is null and judged_through = ${judgedThrough} and ${rosterIs(id, after.members)}`,
  );
  const results = await db.batch(
    changed.length === 0
      ? [arena]
      : [
          db.run(
            sql`update ${arenaPeople} set out_day = j.value ->> 0, payout = j.value ->> 1 from json_each(${JSON.stringify(people)}) j where ${arenaPeople.arenaId} = ${id} and ${arenaPeople.userId} = j.key and exists (select 1 from ${arenas} a where a.id = ${id} and a.ended_on is null and a.judged_through = ${judgedThrough}) and ${rosterIs(id, before.members)}`,
          ),
          arena,
        ],
  );
  return (results.at(-1)?.meta.changes ?? 0) > 0;
}

async function settledOne(db: Db, judged: Judged, now: number, days = Infinity): Promise<Judged> {
  const { arena, members } = judged;
  const last = lastClosed(arena, now);
  if (days < 1) return judged;
  const first = arena.judgedThrough + 1;
  const through = Math.max(last ?? 0, ...members.map((m) => m.outDay ?? 0));
  const evidence =
    through < first
      ? NO_EVIDENCE
      : await evidenceOf(
          db,
          arena.id,
          addDays(arena.startsOn, first - 1),
          addDays(arena.startsOn, through - 1),
          members.filter((m) => inOn(m, first)).map((m) => m.userId),
        );
  const verdict = judge(arena, members, evidence.proofs, evidence.sets, now);
  if (!verdict) return judged;
  const next = applied(judged, verdict);
  if (await committed(db, judged, next)) return settledOne(db, next, now, days - 1);
  const [current] = await judgedOf(db, [arena.id]);
  return current ?? judged;
}

const settledOrStored = (db: Db, judged: Judged, now: number, days?: number) =>
  settledOne(db, judged, now, days).catch((error: unknown) => {
    Sentry.captureException(error, { extra: { arenaId: judged.arena.id } });
    return judged;
  });

const settle = async (db: Db, arenaIds: readonly string[], now: number) =>
  Promise.all((await judgedOf(db, arenaIds)).map((judged) => settledOrStored(db, judged, now)));

export async function settleArenas(db: Db, now: number) {
  // shortcut: judges at most SETTLE_PAGE random arenas with a day, an own-deadline out or a cancel due and ARENA_DAYS_PER_RUN arena-days an hour (reads judge their own); keep a settled-at cursor once open arenas outgrow a few pages.
  const due = await db
    .select({ id: arenas.id })
    .from(arenas)
    .where(
      and(
        isNull(arenas.endedOn),
        lte(arenas.startsOn, firstToday(now)),
        sql`(date(${arenas.startsOn}, '+' || ${arenas.judgedThrough} || ' days') <= ${closedSomewhereBy(now)} or (select count(*) from ${arenaPeople} p where p.arena_id = ${arenas.id}) < 2 or (${arenas.endless} = 0 and not exists (select 1 from ${arenaPeople} p where p.arena_id = ${arenas.id} and p.out_day is null)) or (select count(*) from ${arenaPeople} p where p.arena_id = ${arenas.id} and p.out_day is null) = 1)`,
      ),
    )
    .orderBy(sql`random()`)
    .limit(SETTLE_PAGE);
  let left = ARENA_DAYS_PER_RUN;
  for (const { id } of due) {
    if (left < 1) return;
    const [judged] = await judgedOf(db, [id]);
    if (!judged) continue;
    const after = await settledOrStored(db, judged, now, left);
    left -= after.arena.judgedThrough - judged.arena.judgedThrough;
  }
}

const potOf = (members: readonly PersonRow[]) => members.reduce((sum, m) => sum + m.stake, 0);
const runningDay = (arena: ArenaRow, today: Day) =>
  phase(arena, today) === 'running' ? dayIn(arena, today) : null;

const summaryOf = (arena: Omit<ArenaRow, 'plan'>) => ({
  name: arena.name,
  days: arena.days,
  dailyTotal: arena.dailyTotal,
  endless: arena.endless,
  public: arena.public,
  startsOn: arena.startsOn,
});
const copyOf = (arena: ArenaRow) => ({ ...summaryOf(arena), plan: arena.plan });

const nicknamesFor = async (db: Db, userIds: readonly string[], reader: Reader | null) =>
  !reader || reader.anonymous ? new Map<string, string>() : nicknamesOf(db, userIds);

function named(nicknames: ReadonlyMap<string, string>, arenaId: string, member: PersonRow) {
  const nickname = nicknames.get(member.userId);
  return nickname === undefined
    ? { name: aliasOf(arenaId, member.alias), alias: true }
    : { name: nickname, alias: false };
}

function todayOf(
  arena: ArenaRow,
  version: Version | null,
  member: PersonRow,
  evidence: Evidence,
  today: Day,
) {
  const day = runningDay(arena, today);
  if (day === null || member.outDay !== null || !version) return null;
  if (restOn(version, day)) return 'rest' as const;
  const proofs = evidence.proofs.filter(
    (p) => p.arenaId === arena.id && p.userId === member.userId,
  );
  return passed(arena, version, proofs, evidence.sets, day)
    ? ('done' as const)
    : ('pending' as const);
}

function cardOf(
  { arena, members }: Judged,
  me: PersonRow,
  nicknames: ReadonlyMap<string, string>,
  evidence: Evidence,
  today: Day,
  version = versionOf(arena),
) {
  const stillIn = members.filter((m) => m.outDay === null);
  return {
    id: arena.id,
    ...copyOf(arena),
    stake: arena.stake,
    size: arena.size,
    joined: members.length,
    stillIn: stillIn.length,
    pot: potOf(members),
    state: phase(arena, today),
    day: runningDay(arena, today),
    you: {
      status: me.outDay === null ? ('in' as const) : ('out' as const),
      today: todayOf(arena, version, me, evidence, today),
    },
    faces: stillIn
      .filter((m) => m.userId !== me.userId)
      .map((m) => named(nicknames, arena.id, m).name)
      .slice(0, FACES),
  };
}

const leftOut = (m: PersonRow) => m.leftOn !== null && m.leftOn === m.outDay;

function resultOf({ arena, members }: Judged, me: PersonRow) {
  const cancelled =
    arena.cancelled === 'organizer' && arena.ownerId === me.userId ? 'you' : arena.cancelled;
  const lasting = (m: PersonRow) => m.outDay ?? Infinity;
  return {
    id: arena.id,
    ...copyOf(arena),
    endedOn: arena.endedOn ?? arena.startsOn,
    cancelled,
    size: members.length,
    place:
      arena.endless && cancelled === null
        ? 1 + members.filter((m) => lasting(m) > lasting(me)).length
        : null,
    outDay: me.outDay,
    left: leftOut(me),
    stake: me.stake,
    payout: me.payout ?? 0,
    pot: potOf(members),
    winners: arena.winners ?? 0,
  };
}

const sorted = <T extends { joinedAt: number; alias: number }>(members: T[]) =>
  [...members].sort((a, b) => a.joinedAt - b.joinedAt || a.alias - b.alias);

async function myArenaIds(db: Db, userId: string) {
  const rows = await db
    .select({ id: arenaPeople.arenaId })
    .from(arenaPeople)
    .where(eq(arenaPeople.userId, userId));
  return rows.map((r) => r.id);
}

async function myOpenArenaIds(db: Db, userId: string) {
  const rows = await db
    .select({ id: arenaPeople.arenaId })
    .from(arenaPeople)
    .innerJoin(arenas, eq(arenas.id, arenaPeople.arenaId))
    .where(and(eq(arenaPeople.userId, userId), isNull(arenas.endedOn)));
  return rows.map((r) => r.id);
}

export const isMember = async (db: Db, arenaId: string, userId: string) =>
  (await db.$count(
    arenaPeople,
    and(eq(arenaPeople.arenaId, arenaId), eq(arenaPeople.userId, userId)),
  )) > 0;

async function settledKarma(db: Db, userId: string, today: Day, now: number) {
  await settle(db, await myOpenArenaIds(db, userId), now);
  const karma = await karmaOf(db, [userId], today);
  return karma.get(userId) ?? { free: 0, staked: null };
}

function totalsOf(results: ReturnType<typeof resultOf>[]) {
  return {
    count: results.length,
    lasted: results.filter((r) => r.cancelled === null && r.outDay === null).length,
    karma: results.reduce((sum, r) => sum + r.payout - r.stake, 0),
  };
}

// shortcut: every read loads the whole history of the caller's arenas; page it once histories get long.
async function mine(db: Db, userId: string, now: number) {
  const judged = await settle(db, await myArenaIds(db, userId), now);
  const entries = judged.flatMap((entry) => {
    const me = entry.members.find((m) => m.userId === userId);
    return me ? [{ ...entry, members: sorted(entry.members), me }] : [];
  });
  const finished = entries
    .filter((e) => e.arena.endedOn !== null)
    .map((e) => ({ result: resultOf(e, e.me), seen: e.me.seenAt !== null }))
    .sort((a, b) => b.result.endedOn.localeCompare(a.result.endedOn));
  return { entries, finished };
}

const joinedCount = sql<number>`(select count(*) from ${arenaPeople} p where p.arena_id = ${arenas.id})`;

const { plan: _plan, ...listedColumns } = getColumns(arenas);

async function listed(db: Db, userId: string | null, today: Day) {
  const rows = await db
    .select({ arena: listedColumns, joined: joinedCount.mapWith(Number) })
    .from(arenas)
    .where(
      and(
        eq(arenas.public, true),
        isNull(arenas.endedOn),
        gte(arenas.startsOn, today),
        sql`${joinedCount} < ${arenas.size}`,
        sql`not exists (select 1 from ${arenaPeople} p where p.arena_id = ${arenas.id} and p.user_id = ${userId})`,
      ),
    )
    .orderBy(arenas.startsOn, arenas.id)
    .limit(MAX_LISTED);
  return rows.map(({ arena, joined }) => ({
    code: arena.code,
    ...summaryOf(arena),
    stake: arena.stake,
    size: arena.size,
    joined,
  }));
}

export async function overview(db: Db, reader: Reader, today: Day, now: number) {
  const { userId } = reader;
  const month = today.slice(0, 7);
  const { entries, finished } = await mine(db, userId, now);
  const open = entries.filter((e) => e.arena.endedOn === null);
  const running = open.filter((e) => runningDay(e.arena, today) !== null).map((e) => e.arena.id);
  const [karma, nickname, nicknames, evidence, shown] = await Promise.all([
    karmaOf(db, [userId], today),
    nicknameOf(db, userId),
    nicknamesFor(
      db,
      open.flatMap((e) => e.members.map((m) => m.userId)),
      reader,
    ),
    evidenceOn(db, running, today, today, eq(arenaPeople.userId, userId)),
    listed(db, userId, today),
  ]);
  const you = karma.get(userId) ?? { free: 0, reserved: 0, tier: 'bronze', droppedFrom: null };
  return {
    free: you.free,
    reserved: you.reserved,
    tier: you.tier,
    nickname,
    season: { month, droppedFrom: you.droppedFrom },
    mine: open.map((e) => cardOf(e, e.me, nicknames, evidence, today)),
    organizing: open.some((e) => e.arena.ownerId === userId),
    listed: shown,
    finished: totalsOf(finished.map((f) => f.result)),
    results: finished.filter((f) => !f.seen).map((f) => f.result),
  };
}

export const publicList = async (db: Db, reader: Reader | null, today: Day) => ({
  listed: await listed(db, reader?.userId ?? null, today),
});

export async function history(db: Db, userId: string, now: number) {
  const rows = (await mine(db, userId, now)).finished.map((f) => f.result);
  return { totals: totalsOf(rows), rows };
}

export async function markSeen(db: Db, userId: string, arenaIds: string[]) {
  if (arenaIds.length === 0) return;
  await db
    .update(arenaPeople)
    .set({ seenAt: Date.now() })
    .where(and(eq(arenaPeople.userId, userId), inList(arenaPeople.arenaId, arenaIds)));
}

async function peopleOf(
  db: Db,
  { arena, members }: Judged,
  reader: Reader | null,
  today: Day,
  version: Version | null,
) {
  const ids = members.map((m) => m.userId);
  const stillIn = members.filter((m) => m.outDay === null).map((m) => m.userId);
  const [nicknames, karma, evidence] = await Promise.all([
    nicknamesFor(db, ids, reader),
    karmaOf(db, ids, today),
    evidenceOf(db, arena.id, today, today, runningDay(arena, today) === null ? [] : stillIn),
  ]);
  const people = members.map((m) => ({
    ...named(nicknames, arena.id, m),
    tier: karma.get(m.userId)?.tier ?? 'bronze',
    you: reader?.anonymous === false && m.userId === reader.userId,
    organizer: m.userId === arena.ownerId,
    status: m.outDay === null ? ('in' as const) : ('out' as const),
    outDay: m.outDay,
    left: leftOut(m),
    today: todayOf(arena, version, m, evidence, today),
  }));
  return { people, nicknames, evidence };
}

export async function detail(db: Db, reader: Reader, arenaId: string, today: Day, now: number) {
  const { userId } = reader;
  if (!(await isMember(db, arenaId, userId))) return null;
  const [found] = await settle(db, [arenaId], now);
  const me = found?.members.find((m) => m.userId === userId);
  if (!found || !me) return null;
  const judged = { arena: found.arena, members: sorted(found.members) };
  const { arena } = judged;
  const version = versionOf(arena);
  const { people, nicknames, evidence } = await peopleOf(db, judged, reader, today, version);
  return {
    ...cardOf(judged, me, nicknames, evidence, today, version),
    code: arena.code,
    canCancel: arena.ownerId === userId && arena.endedOn === null && !startedSomewhere(arena, now),
    people,
    result: arena.endedOn === null ? null : resultOf(judged, me),
  };
}

function refusalOf(arena: ArenaRow, joined: number, today: Day, you: Joiner) {
  if (phase(arena, today) === 'cancelled') return 'cancelled' as const;
  if (!joinOpen(arena, today)) return 'started' as const;
  if (joined >= arena.size) return 'full' as const;
  if (!you.named) return you.signedIn ? ('nickname' as const) : ('signIn' as const);
  return arena.stake > you.free ? ('karma' as const) : null;
}

type Joiner = { signedIn: boolean; named: boolean; free: number };

async function joinerOf(db: Db, reader: Reader | null, today: Day, now: number): Promise<Joiner> {
  if (!reader || reader.anonymous) return { signedIn: false, named: false, free: 0 };
  const [{ free }, nickname] = await Promise.all([
    settledKarma(db, reader.userId, today, now),
    nicknameOf(db, reader.userId),
  ]);
  return { signedIn: true, named: nickname !== null, free };
}

const arenaCoded = async (db: Db, code: string) =>
  (await db.select().from(arenas).where(eq(arenas.code, code)))[0];

async function preview(db: Db, reader: Reader | null, arenaId: string, today: Day, now: number) {
  const [[found], you] = await Promise.all([
    settle(db, [arenaId], now),
    joinerOf(db, reader, today, now),
  ]);
  if (!found) return null;
  const judged = { arena: found.arena, members: sorted(found.members) };
  const { arena, members } = judged;
  const { people } = await peopleOf(db, judged, reader, today, versionOf(arena));
  const member = reader !== null && members.some((m) => m.userId === reader.userId);
  return {
    id: arena.id,
    ...copyOf(arena),
    stake: arena.stake,
    size: arena.size,
    joined: members.length,
    stillIn: members.filter((m) => m.outDay === null).length,
    pot: potOf(members),
    state: phase(arena, today),
    day: runningDay(arena, today),
    people,
    member,
    problem: member ? null : refusalOf(arena, members.length, today, you),
    free: you.free,
  };
}

async function entry(db: Db, userId: string, code: string) {
  const arena = await arenaCoded(db, code);
  if (!arena) return refused('gone');
  return { arena, member: await isMember(db, arena.id, userId) };
}

export async function invite(
  db: Db,
  reader: Reader | null,
  code: string,
  today: Day | null,
  now: number,
) {
  const arena = await arenaCoded(db, code);
  if (!arena) return refused('gone');
  if (!today) return refused('clock');
  const shown = await preview(db, reader, arena.id, today, now);
  return shown ? { shown } : refused('gone');
}

const lost = async (db: Db, userId: string) =>
  (await db.$count(deletions, eq(deletions.userId, userId))) > 0
    ? { problem: 'deleting' as const }
    : refused('busy');

export async function join(
  db: Db,
  userId: string,
  code: string,
  today: Day | null,
  now: number,
): Promise<Refused | { id: string }> {
  const found = await entry(db, userId, code);
  if ('problem' in found) return found;
  const { arena } = found;
  if (!found.member && arena.cancelled !== null) return refused('cancelled');
  if (!today) return refused('clock');
  if (found.member) return { id: arena.id };
  if (!(await nicknameOf(db, userId))) return refused('nickname');
  const reader = { userId, anonymous: false };
  for (let tries = 0; tries < 2; tries++) {
    if (joinOpen(arena, today) && (await joined(db, userId, arena, today, now))) {
      return { id: arena.id };
    }
    if (await isMember(db, arena.id, userId)) return { id: arena.id };
    const problem = (await preview(db, reader, arena.id, today, now))?.problem;
    if (problem) return refused(problem);
  }
  return lost(db, userId);
}

const nextAlias = (arenaId: string) =>
  sql`(select coalesce(max(r.alias), -1) + 1 from ${arenaPeople} r where r.arena_id = ${arenaId})`;

async function joined(db: Db, userId: string, arena: ArenaRow, today: Day, now: number) {
  const karma = await settledKarma(db, userId, today, now);
  const { meta } = await db.run(
    sql`insert into ${arenaPeople} (arena_id, user_id, joined_at, joined_on, alias, stake) select ${arena.id}, ${userId}, ${now}, ${today}, ${nextAlias(arena.id)}, ${arena.stake} where ${stillOpen(arena.id)} and (select count(*) from ${arenaPeople} r where r.arena_id = ${arena.id}) < ${arena.size} and ${affords(userId, karma, arena.stake)} on conflict do nothing`,
  );
  return meta.changes > 0;
}

export type Publish = NewArena;

const ownsOpen = (userId: string) =>
  sql`${arenas.ownerId} = ${userId} and ${arenas.endedOn} is null and exists (select 1 from ${arenaPeople} p where p.arena_id = ${arenas.id} and p.user_id = ${userId})`;

const CODE_LETTERS = 'abcdefghjkmnpqrstuvwxyz23456789';
const CODE_LENGTH = 12;
const newCode = () =>
  Array.from(
    crypto.getRandomValues(new Uint8Array(CODE_LENGTH)),
    (b) => CODE_LETTERS[b % CODE_LETTERS.length],
  ).join('');

async function inserted(
  db: Db,
  userId: string,
  input: Publish,
  today: Day,
  now: number,
  pro: () => Promise<boolean>,
): Promise<Refused | boolean> {
  const { id } = input;
  if (!startOpen(today, input.startsOn)) return refused('start');
  if (!(await nicknameOf(db, userId))) return refused('nickname');
  const karma = await settledKarma(db, userId, today, now);
  if (input.stake > karma.free) return refused('karma');
  const owns = await db.$count(arenas, ownsOpen(userId));
  if (owns > 0 && !(await pro())) return refused('limit');
  const [arena] = await db.batch([
    db.run(
      sql`insert into ${arenas} (id, owner_id, code, name, plan, days, daily_total, endless, public, starts_on, stake, size) select ${id}, ${userId}, ${newCode()}, ${input.name}, ${JSON.stringify(input.plan)}, ${input.days}, ${Number(input.dailyTotal)}, ${Number(input.endless)}, ${Number(input.public)}, ${input.startsOn}, ${input.stake}, ${input.size} where (${owns > 0 ? 1 : 0} or not exists (select 1 from ${arenas} where ${ownsOpen(userId)})) and ${affords(userId, karma, input.stake)} on conflict do nothing`,
    ),
    db.run(
      sql`insert into ${arenaPeople} (arena_id, user_id, joined_at, joined_on, alias, stake) select ${id}, ${userId}, ${now}, ${today}, 0, ${input.stake} where changes() = 1`,
    ),
  ]);
  return arena.meta.changes > 0;
}

export async function publish(
  db: Db,
  userId: string,
  input: Publish,
  today: Day | null,
  now: number,
  pro: () => Promise<boolean>,
): Promise<Refused | { id: string }> {
  const { id } = input;
  const made = async () => {
    const [arena] = await db
      .select({ ownerId: arenas.ownerId })
      .from(arenas)
      .where(eq(arenas.id, id));
    return arena && (arena.ownerId === userId ? { id } : refused('taken'));
  };
  for (let tries = 0; tries < 2; tries++) {
    const found = await made();
    if (found) return found;
    if (!today) return refused('clock');
    const done = await inserted(db, userId, input, today, now, pro);
    if (done === true) return { id };
    if (done !== false) return (await made()) ?? done;
  }
  return (await made()) ?? lost(db, userId);
}

const cancelling = (
  db: Db,
  arenaId: string,
  today: Day,
  cancelled: 'organizer' | 'tooFew' = 'organizer',
  only = sql`1`,
) =>
  [
    db
      .update(arenaPeople)
      .set({ payout: sql`${arenaPeople.stake}` })
      .where(
        and(eq(arenaPeople.arenaId, arenaId), isNull(arenaPeople.payout), stillOpen(arenaId), only),
      ),
    db
      .update(arenas)
      .set({ cancelled, endedOn: today, winners: 0 })
      .where(and(eq(arenas.id, arenaId), isNull(arenas.endedOn), only)),
  ] as const;

const alone = (arenaId: string) =>
  sql`(select count(*) from ${arenaPeople} p where p.arena_id = ${arenaId}) < 2`;

const emptied = (arenaId: string) =>
  sql`not exists (select 1 from ${arenaPeople} p where p.arena_id = ${arenaId})`;

export async function cancel(
  db: Db,
  userId: string,
  arenaId: string,
  today: Day | null,
  now: number,
): Promise<Refused | 'cancelled'> {
  if (!(await isMember(db, arenaId, userId))) return refused('gone');
  const [found] = await settle(db, [arenaId], now);
  if (!found) return refused('gone');
  const { arena } = found;
  if (arena.ownerId !== userId) return refused('notOrganizer');
  if (arena.cancelled !== null) return 'cancelled';
  if (arena.endedOn !== null || startedSomewhere(arena, now)) return refused('started');
  if (!today) return refused('clock');
  await db.batch(cancelling(db, arenaId, today));
  return 'cancelled';
}

export async function leave(
  db: Db,
  userId: string,
  arenaId: string,
  today: Day | null,
  now: number,
  refund: boolean,
): Promise<Refused | 'left'> {
  if (!(await isMember(db, arenaId, userId))) return refused('gone');
  const [found] = await settle(db, [arenaId], now);
  const me = found?.members.find((m) => m.userId === userId);
  if (!found || !me) return refused('gone');
  if (!today) return refused('clock');
  const { arena } = found;
  const state = phase(arena, today);
  if (state !== 'waiting' && state !== 'running') return refused('over');
  const waiting = state === 'waiting' && !startedEverywhere(arena, now);
  if (refund && !waiting) return refused('started');
  const mine = and(
    eq(arenaPeople.arenaId, arenaId),
    eq(arenaPeople.userId, userId),
    stillOpen(arenaId),
  );
  if (waiting && arena.ownerId === userId && !startedSomewhere(arena, now)) {
    await db.batch(cancelling(db, arenaId, today));
  } else if (waiting) {
    await db.batch([
      db.insert(stakeRefunds).select(
        db
          .select({
            userId: arenaPeople.userId,
            stakedOn: arenaPeople.joinedOn,
            stake: arenaPeople.stake,
            refundedOn: sql<Day>`max(${arenaPeople.joinedOn}, ${today})`.as('refunded_on'),
          })
          .from(arenaPeople)
          .where(mine),
      ),
      db.delete(arenaPeople).where(mine),
      ...cancelling(db, arenaId, today, 'tooFew', emptied(arenaId)),
    ]);
  } else if (me.outDay === null) {
    const day = Math.max(1, dayIn(arena, today));
    await db
      .update(arenaPeople)
      .set({ outDay: day, leftOn: day })
      .where(and(mine, isNull(arenaPeople.outDay)));
  }
  return 'left';
}

export const droppingFromOpenArenas = (db: Db, people: SQL) =>
  db
    .delete(arenaPeople)
    .where(
      and(
        people,
        isNull(arenaPeople.outDay),
        sql`exists (select 1 from ${arenas} a where a.id = ${arenaPeople.arenaId} and a.ended_on is null)`,
      ),
    );

async function firstMissed(db: Db, arena: ArenaRow, userId: string, today: Day) {
  const version = versionOf(arena);
  if (!version) return null;
  const last = Math.min(dayIn(arena, today) - 1, lengthOf(arena));
  for (let day = arena.judgedThrough + 1; day <= last; day++) {
    const date = addDays(arena.startsOn, day - 1);
    const evidence = await evidenceOf(db, arena.id, date, date, [userId]);
    if (!passed(arena, version, evidence.proofs, evidence.sets, day)) return day;
  }
  return null;
}

export async function dropAll(db: Db, userId: string, today: Day, now: number) {
  const open = await db
    .select({ arena: arenas, outDay: arenaPeople.outDay })
    .from(arenaPeople)
    .innerJoin(arenas, eq(arenas.id, arenaPeople.arenaId))
    .where(and(eq(arenaPeople.userId, userId), isNull(arenas.endedOn)));
  const arenasIn = open.map((o) => o.arena);
  const cancelled = arenasIn.filter(
    (arena) => arena.ownerId === userId && !startedSomewhere(arena, now),
  );
  const closed = arenasIn.filter(
    (arena) => !cancelled.includes(arena) && joiningClosedEverywhere(arena, now),
  );
  const missed = (
    await Promise.all(
      open
        .filter((o) => o.outDay === null && !cancelled.includes(o.arena))
        .map(async (o) => ({
          arenaId: o.arena.id,
          day: await firstMissed(db, o.arena, userId, today),
        })),
    )
  ).filter((m): m is { arenaId: string; day: number } => m.day !== null);
  await db.batch([
    droppingFromOpenArenas(
      db,
      sql`${eq(arenaPeople.userId, userId)} and not ${inList(arenaPeople.arenaId, [
        ...cancelled.map((a) => a.id),
        ...missed.map((m) => m.arenaId),
      ])}`,
    ),
    ...missed.map(({ arenaId, day }) =>
      db
        .update(arenaPeople)
        .set({ outDay: day })
        .where(
          and(
            eq(arenaPeople.arenaId, arenaId),
            eq(arenaPeople.userId, userId),
            isNull(arenaPeople.outDay),
            stillOpen(arenaId),
          ),
        ),
    ),
    ...cancelled.flatMap((arena) => cancelling(db, arena.id, today)),
    ...closed.flatMap((arena) => cancelling(db, arena.id, today, 'tooFew', alone(arena.id))),
    ...arenasIn
      .filter(
        (arena) =>
          !cancelled.includes(arena) && !closed.includes(arena) && !startedEverywhere(arena, now),
      )
      .flatMap((arena) => cancelling(db, arena.id, today, 'tooFew', emptied(arena.id))),
  ]);
}
