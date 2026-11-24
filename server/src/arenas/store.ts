import { and, count, eq, exists, gt, gte, isNull, lte, or, sql, type SQL } from 'drizzle-orm';
import type { SQLiteColumn } from 'drizzle-orm/sqlite-core';

import { addDays, type Day } from '@/lib/day';
import { readSets, type LoggedSet } from '@/workout/plan/logged-set';

import { inList, type Db } from '../db/db';
import { arenaPeople, arenas, deletions, runs, sets, workouts } from '../db/schema';
import { nicknameOf, nicknamesOf } from '../nicknames/store';
import {
  dayIn,
  inOn,
  judge,
  latestToday,
  nextDay,
  passedDays,
  phase,
  settledBy,
  joinOpen,
  startedSomewhere,
  type Proof,
  type Verdict,
} from './judge';
import { FIRST_SEASON, lastDayOf, season, type SeasonMoves } from './karma';

export const MIN_STAKE = 5;
export const MAX_STAKE = 100;
export const DAYS = [1, 7, 14, 21, 30];
export const MAX_SIZE = 15;
export const LEAD_DAYS = 60;
const SETTLE_PAGE = 100;
const ARENA_DAYS_PER_RUN = 30;
const HOUR_MS = 3_600_000;
const CLOCK_SKEW_MS = 10 * 60_000;

type ArenaRow = typeof arenas.$inferSelect;
type PersonRow = typeof arenaPeople.$inferSelect;
type Judged = { arena: ArenaRow; members: PersonRow[] };
type Evidence = {
  proofs: (Proof & { arenaId: string | null })[];
  sets: ReadonlyMap<string, readonly LoggedSet[]>;
};

const monthOf = (column: SQLiteColumn) => sql<string>`substr(${column}, 1, 7)`;
const FIRST_DAY = `${FIRST_SEASON}-01`;

const localDayStart = sql`unixepoch(${workouts.day}) * 1000 - ${workouts.tzOffsetMin} * 60000`;
const onTime = sql`${workouts.startedAt} >= ${localDayStart} and ${workouts.startedAt} < ${localDayStart} + ${24 * HOUR_MS} and max(${workouts.startedAt}, ${sets.startedAt}, ${sets.endedAt}) <= ${sets.receivedAt} + ${CLOCK_SKEW_MS} and ${sets.receivedAt} <= ${localDayStart} + ${36 * HOUR_MS}`;

export async function karmaOf(db: Db, userIds: readonly string[], month: string) {
  const ids = [...new Set(userIds)];
  if (ids.length === 0) return new Map<string, never>();
  const [proven, ended, open] = await db.batch([
    db
      .select({
        userId: workouts.userId,
        month: monthOf(workouts.day),
        days: sql<number>`count(distinct ${workouts.day})`.mapWith(Number),
      })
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
                  or(gt(sets.reps, 0), gt(sets.heldMs, 0)),
                  onTime,
                ),
              ),
          ),
        ),
      )
      .groupBy(workouts.userId, monthOf(workouts.day)),
    db
      .select({
        userId: arenaPeople.userId,
        month: monthOf(arenas.endedOn),
        net: sql<number>`sum(${arenaPeople.payout} - ${arenaPeople.stake})`.mapWith(Number),
        arenas: count(),
      })
      .from(arenaPeople)
      .innerJoin(arenas, eq(arenas.id, arenaPeople.arenaId))
      .where(and(inList(arenaPeople.userId, ids), gte(arenas.endedOn, FIRST_DAY)))
      .groupBy(arenaPeople.userId, monthOf(arenas.endedOn)),
    db
      .select({
        userId: arenaPeople.userId,
        locked: sql<number>`sum(${arenaPeople.stake})`.mapWith(Number),
      })
      .from(arenaPeople)
      .innerJoin(arenas, eq(arenas.id, arenaPeople.arenaId))
      .where(and(inList(arenaPeople.userId, ids), isNull(arenas.endedOn)))
      .groupBy(arenaPeople.userId),
  ]);
  return new Map(
    ids.map((id) => {
      const moves = new Map<string, SeasonMoves>();
      for (const row of proven.filter((r) => r.userId === id))
        moves.set(row.month, { days: row.days, net: 0 });
      for (const row of ended.filter((r) => r.userId === id))
        moves.set(row.month, { days: moves.get(row.month)?.days ?? 0, net: row.net });
      const now = season(moves, month);
      const locked = open.find((r) => r.userId === id)?.locked ?? 0;
      const settled = ended.filter((r) => r.userId === id).reduce((sum, r) => sum + r.arenas, 0);
      return [id, { ...now, settled, locked, free: Math.max(0, now.balance - locked) }];
    }),
  );
}

const lockedBy = (userId: string) =>
  sql`(select coalesce(sum(p.stake), 0) from ${arenaPeople} p inner join ${arenas} a on a.id = p.arena_id where p.user_id = ${userId} and a.ended_on is null)`;
const settledFor = (userId: string) =>
  sql`(select count(*) from ${arenaPeople} p inner join ${arenas} a on a.id = p.arena_id where p.user_id = ${userId} and a.ended_on >= ${FIRST_DAY})`;
const affords = (userId: string, karma: { balance: number; settled: number }, stake: number) =>
  sql`${settledFor(userId)} = ${karma.settled} and max(0, ${karma.balance} - ${lockedBy(userId)}) >= ${stake} and not exists (select 1 from ${deletions} d where d.user_id = ${userId})`;
const stillOpen = (arenaId: string) =>
  sql`exists (select 1 from ${arenas} a where a.id = ${arenaId} and a.ended_on is null)`;

const NO_EVIDENCE: Evidence = { proofs: [], sets: new Map() };

async function evidenceOn(
  db: Db,
  arenaIds: readonly string[],
  day: Day,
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
      .where(eq(workouts.day, day)),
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
      .where(and(eq(workouts.day, day), onTime)),
  ]);
  return {
    proofs: proofs.map((p) => ({ ...p, id: `${p.userId}/${p.id}` })),
    sets: readSets(logged.map((s) => ({ ...s, workoutId: `${s.userId}/${s.workoutId}` }))),
  };
}

const evidenceOf = (db: Db, arenaId: string, day: Day, userIds: readonly string[]) =>
  evidenceOn(db, [arenaId], day, inList(arenaPeople.userId, userIds));

const outOn = (arena: Pick<ArenaRow, 'startsOn'>, outDay: number) =>
  addDays(arena.startsOn, outDay - 1);

async function judgedOf(db: Db, arenaIds: readonly string[]): Promise<Judged[]> {
  if (arenaIds.length === 0) return [];
  const [rows, people] = await db.batch([
    db.select().from(arenas).where(inList(arenas.id, arenaIds)),
    db.select().from(arenaPeople).where(inList(arenaPeople.arenaId, arenaIds)),
  ]);
  return rows.map((arena) => ({ arena, members: people.filter((p) => p.arenaId === arena.id) }));
}

function applied({ arena, members }: Judged, verdict: Verdict, now: number): Judged {
  const { judgedThrough, outDays, end } = verdict;
  const finished = end && {
    endedOn: end.endedOn,
    cancelledAt: end.cancelled ? now : null,
    winners: end.winners,
  };
  return {
    arena: { ...arena, judgedThrough, ...finished },
    members: members.map((m) => {
      const outDay = outDays.get(m.userId) ?? null;
      return {
        ...m,
        outDay,
        outOn: outDay === null ? null : outOn(arena, outDay),
        payout: end?.payouts.get(m.userId) ?? m.payout,
      };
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
  const people = Object.fromEntries(changed.map((m) => [m.userId, [m.outDay, m.outOn, m.payout]]));
  const arena = db.run(
    sql`update ${arenas} set judged_through = ${after.arena.judgedThrough}, ended_on = ${after.arena.endedOn}, cancelled_at = ${after.arena.cancelledAt}, winners = ${after.arena.winners} where id = ${id} and ended_on is null and judged_through = ${judgedThrough} and ${rosterIs(id, after.members)}`,
  );
  const results = await db.batch(
    changed.length === 0
      ? [arena]
      : [
          db.run(
            sql`update ${arenaPeople} set out_day = j.value ->> 0, out_on = j.value ->> 1, payout = j.value ->> 2 from json_each(${JSON.stringify(people)}) j where ${arenaPeople.arenaId} = ${id} and ${arenaPeople.userId} = j.key and exists (select 1 from ${arenas} a where a.id = ${id} and a.ended_on is null and a.judged_through = ${judgedThrough}) and ${rosterIs(id, before.members)}`,
          ),
          arena,
        ],
  );
  return (results.at(-1)?.meta.changes ?? 0) > 0;
}

async function settledOne(db: Db, judged: Judged, now: number, days = Infinity): Promise<Judged> {
  const { arena, members } = judged;
  const day = nextDay(arena, now);
  if (days < 1) return judged;
  const evidence =
    day === null
      ? NO_EVIDENCE
      : await evidenceOf(
          db,
          arena.id,
          addDays(arena.startsOn, day - 1),
          members.filter((m) => inOn(m, day)).map((m) => m.userId),
        );
  const verdict = judge(arena, members, evidence.proofs, evidence.sets, now);
  if (!verdict) return judged;
  const next = applied(judged, verdict, now);
  if (await committed(db, judged, next)) return settledOne(db, next, now, days - 1);
  const [current] = await judgedOf(db, [arena.id]);
  return current ?? judged;
}

const settle = async (db: Db, arenaIds: readonly string[], now: number) =>
  Promise.all((await judgedOf(db, arenaIds)).map((judged) => settledOne(db, judged, now)));

export async function settleArenas(db: Db, now: number) {
  // shortcut: judges at most SETTLE_PAGE random arenas with a day or cancel due and ARENA_DAYS_PER_RUN arena-days an hour (reads judge their own); keep a settled-at cursor once open arenas outgrow a few pages.
  const due = await db
    .select({ id: arenas.id })
    .from(arenas)
    .where(
      and(
        isNull(arenas.endedOn),
        lte(arenas.startsOn, latestToday(now)),
        sql`(date(${arenas.startsOn}, '+' || ${arenas.judgedThrough} || ' days') <= ${settledBy(now)} or (select count(*) from ${arenaPeople} p where p.arena_id = ${arenas.id}) < 2)`,
      ),
    )
    .orderBy(sql`random()`)
    .limit(SETTLE_PAGE);
  let left = ARENA_DAYS_PER_RUN;
  for (const { id } of due) {
    if (left < 1) return;
    const [judged] = await judgedOf(db, [id]);
    if (!judged) continue;
    const after = await settledOne(db, judged, now, left);
    left -= after.arena.judgedThrough - judged.arena.judgedThrough;
  }
}

export async function awaitingVerdict(db: Db, userIds: readonly string[], now: number) {
  const open = await db
    .selectDistinct({ id: arenaPeople.arenaId })
    .from(arenaPeople)
    .innerJoin(arenas, eq(arenas.id, arenaPeople.arenaId))
    .where(and(inList(arenaPeople.userId, userIds), isNull(arenas.endedOn)));
  const asked = new Set(userIds);
  const judged = await settle(
    db,
    open.map((a) => a.id),
    now,
  );
  return judged.flatMap(({ arena, members }) =>
    arena.endedOn !== null
      ? []
      : members
          .filter(
            (m) => asked.has(m.userId) && (m.outDay === null || arena.judgedThrough < m.outDay - 1),
          )
          .map((m) => m.userId),
  );
}

const potOf = (members: readonly PersonRow[]) => members.reduce((sum, m) => sum + m.stake, 0);
const runningDay = (arena: ArenaRow, today: Day) =>
  phase(arena, today) === 'running' ? dayIn(arena, today) : null;

function todayOf(arena: ArenaRow, member: PersonRow, evidence: Evidence, today: Day) {
  const day = runningDay(arena, today);
  if (day === null || member.outDay !== null) return null;
  const proofs = evidence.proofs.filter(
    (p) => p.arenaId === arena.id && p.userId === member.userId,
  );
  return passedDays(arena, proofs, evidence.sets, today).has(day) ? 'done' : 'pending';
}

function cardOf(
  { arena, members }: Judged,
  me: PersonRow,
  names: ReadonlyMap<string, string>,
  evidence: Evidence,
  today: Day,
) {
  return {
    id: arena.id,
    name: arena.name,
    plan: arena.plan,
    days: arena.days,
    startsOn: arena.startsOn,
    stake: arena.stake,
    size: arena.size,
    joined: members.length,
    stillIn: members.filter((m) => m.outDay === null).length,
    pot: potOf(members),
    state: phase(arena, today),
    day: runningDay(arena, today),
    you: {
      status: me.outDay === null ? ('in' as const) : ('out' as const),
      today: todayOf(arena, me, evidence, today),
    },
    faces: members
      .filter((m) => m.userId !== me.userId)
      .slice(0, 3)
      .map((m) => names.get(m.userId) ?? null),
  };
}

function resultOf({ arena, members }: Judged, me: PersonRow) {
  const cancelled = arena.cancelledAt !== null;
  const endedOn = arena.endedOn ?? arena.startsOn;
  const lasting = (m: PersonRow) => m.outDay ?? Infinity;
  return {
    id: arena.id,
    name: arena.name,
    plan: arena.plan,
    days: arena.days,
    endedOn,
    state: cancelled ? ('cancelled' as const) : ('ended' as const),
    size: members.length,
    lasted: members.filter((m) => m.outDay === null).length,
    place:
      arena.days === null && !cancelled
        ? 1 + members.filter((m) => lasting(m) > lasting(me)).length
        : null,
    outDay: me.outDay,
    stake: me.stake,
    payout: me.payout ?? 0,
    pot: potOf(members),
    winners: arena.winners ?? 0,
  };
}

const sorted = <T extends { joinedAt: number }>(members: T[]) =>
  [...members].sort((a, b) => a.joinedAt - b.joinedAt);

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

const isMember = async (db: Db, arenaId: string, userId: string) =>
  (await db.$count(
    arenaPeople,
    and(eq(arenaPeople.arenaId, arenaId), eq(arenaPeople.userId, userId)),
  )) > 0;

async function settledKarma(db: Db, userId: string, today: Day, now: number) {
  await settle(db, await myOpenArenaIds(db, userId), now);
  const karma = await karmaOf(db, [userId], today.slice(0, 7));
  return karma.get(userId) ?? { balance: 0, settled: 0, free: 0 };
}

function totalsOf(results: ReturnType<typeof resultOf>[]) {
  return {
    count: results.length,
    lasted: results.filter((r) => r.state === 'ended' && r.outDay === null).length,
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

export async function overview(db: Db, userId: string, today: Day, now: number) {
  const month = today.slice(0, 7);
  const { entries, finished } = await mine(db, userId, now);
  const open = entries.filter((e) => e.arena.endedOn === null);
  const running = open.filter((e) => runningDay(e.arena, today) !== null).map((e) => e.arena.id);
  const [karma, nickname, faces, evidence] = await Promise.all([
    karmaOf(db, [userId], month),
    nicknameOf(db, userId),
    nicknamesOf(
      db,
      open.flatMap((e) => e.members.map((m) => m.userId)),
    ),
    evidenceOn(db, running, today, eq(arenaPeople.userId, userId)),
  ]);
  const you = karma.get(userId) ?? { balance: 0, locked: 0, tier: 'bronze', droppedFrom: null };
  return {
    karma: you.balance,
    locked: you.locked,
    tier: you.tier,
    nickname,
    season: { month, endsOn: lastDayOf(month), droppedFrom: you.droppedFrom },
    mine: open.map((e) => cardOf(e, e.me, faces, evidence, today)),
    finished: totalsOf(finished.map((f) => f.result)),
    results: finished.filter((f) => !f.seen).map((f) => f.result),
  };
}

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

export async function detail(db: Db, userId: string, arenaId: string, today: Day, now: number) {
  if (!(await isMember(db, arenaId, userId))) return null;
  const [found] = await settle(db, [arenaId], now);
  const me = found?.members.find((m) => m.userId === userId);
  if (!found || !me) return null;
  const members = sorted(found.members);
  const ids = members.map((m) => m.userId);
  const { arena } = found;
  const stillIn = members.filter((m) => m.outDay === null).map((m) => m.userId);
  const [names, karma, evidence] = await Promise.all([
    nicknamesOf(db, ids),
    karmaOf(db, ids, today.slice(0, 7)),
    evidenceOf(db, arenaId, today, runningDay(arena, today) === null ? [] : stillIn),
  ]);
  return {
    ...cardOf({ arena, members }, me, names, evidence, today),
    code: arena.code,
    organizer: arena.ownerId === userId,
    canCancel: arena.ownerId === userId && arena.endedOn === null && !startedSomewhere(arena, now),
    people: members.map((m) => ({
      nickname: names.get(m.userId) ?? null,
      tier: karma.get(m.userId)?.tier ?? 'bronze',
      you: m.userId === userId,
      organizer: m.userId === arena.ownerId,
      status: m.outDay === null ? ('in' as const) : ('out' as const),
      outDay: m.outDay,
      today: todayOf(arena, m, evidence, today),
    })),
    todayDate: runningDay(arena, today) === null ? null : today,
    result: arena.endedOn === null ? null : resultOf({ arena, members }, me),
  };
}

type Problem = 'started' | 'full' | 'karma' | 'cancelled';

function refusalOf(arena: ArenaRow, joined: number, free: number, today: Day): Problem | null {
  const state = phase(arena, today);
  if (state === 'cancelled') return 'cancelled';
  if (!joinOpen(arena, today)) return 'started';
  if (joined >= arena.size) return 'full';
  return arena.stake > free ? 'karma' : null;
}

export async function invite(db: Db, userId: string, code: string, today: Day, now: number) {
  const [row] = await db.select({ id: arenas.id }).from(arenas).where(eq(arenas.code, code));
  if (!row) return null;
  const [[found], { free }] = await Promise.all([
    settle(db, [row.id], now),
    settledKarma(db, userId, today, now),
  ]);
  if (!found) return null;
  const { arena, members } = found;
  const [karma, organizer] = await Promise.all([
    karmaOf(
      db,
      members.map((m) => m.userId),
      today.slice(0, 7),
    ),
    nicknameOf(db, arena.ownerId),
  ]);
  const member = members.some((m) => m.userId === userId);
  return {
    id: arena.id,
    name: arena.name,
    plan: arena.plan,
    days: arena.days,
    startsOn: arena.startsOn,
    stake: arena.stake,
    size: arena.size,
    joined: members.length,
    organizer,
    tiers: sorted(members).map((m) => karma.get(m.userId)?.tier ?? 'bronze'),
    member,
    problem: member ? null : refusalOf(arena, members.length, free, today),
    free,
  };
}

const lost = async (db: Db, userId: string) => ({
  problem:
    (await db.$count(deletions, eq(deletions.userId, userId))) > 0
      ? ('deleting' as const)
      : ('busy' as const),
});

export async function join(db: Db, userId: string, code: string, today: Day, now: number) {
  if (!(await nicknameOf(db, userId))) return { problem: 'nickname' as const };
  const [arena] = await db.select().from(arenas).where(eq(arenas.code, code));
  if (!arena) return null;
  for (let tries = 0; tries < 2; tries++) {
    if (joinOpen(arena, today) && (await joined(db, userId, arena, today, now))) {
      return { id: arena.id };
    }
    if (await isMember(db, arena.id, userId)) return { id: arena.id };
    const problem = (await invite(db, userId, code, today, now))?.problem;
    if (problem) return { problem };
  }
  return lost(db, userId);
}

async function joined(db: Db, userId: string, arena: ArenaRow, today: Day, now: number) {
  const karma = await settledKarma(db, userId, today, now);
  const { meta } = await db.run(
    sql`insert into ${arenaPeople} (arena_id, user_id, joined_at, stake) select ${arena.id}, ${userId}, ${now}, ${arena.stake} where ${stillOpen(arena.id)} and (select count(*) from ${arenaPeople} r where r.arena_id = ${arena.id}) < ${arena.size} and ${affords(userId, karma, arena.stake)} on conflict do nothing`,
  );
  return meta.changes > 0;
}

export type Publish = {
  name: string;
  plan: unknown;
  dailyTotal: boolean;
  days: number | null;
  startsOn: Day;
  stake: number;
  size: number;
};

const ownsOpen = (userId: string) =>
  sql`${arenas.ownerId} = ${userId} and ${arenas.endedOn} is null and exists (select 1 from ${arenaPeople} p where p.arena_id = ${arenas.id} and p.user_id = ${userId})`;

const CODE_LETTERS = 'abcdefghjkmnpqrstuvwxyz23456789';
const CODE_LENGTH = 12;
const newCode = () =>
  Array.from(
    crypto.getRandomValues(new Uint8Array(CODE_LENGTH)),
    (b) => CODE_LETTERS[b % CODE_LETTERS.length],
  ).join('');

export async function publish(
  db: Db,
  userId: string,
  input: Publish,
  today: Day,
  now: number,
  pro: () => Promise<boolean>,
) {
  if (!(await nicknameOf(db, userId))) return { problem: 'nickname' as const };
  for (let tries = 0; tries < 2; tries++) {
    const karma = await settledKarma(db, userId, today, now);
    if (input.stake > karma.free) return { problem: 'karma' as const };
    const owns = await db.$count(arenas, ownsOpen(userId));
    if (owns > 0 && !(await pro())) return { problem: 'limit' as const };
    const id = crypto.randomUUID();
    const [made] = await db.batch([
      db.run(
        sql`insert into ${arenas} (id, owner_id, code, name, plan, daily_total, days, starts_on, stake, size, created_at) select ${id}, ${userId}, ${newCode()}, ${input.name}, ${JSON.stringify(input.plan)}, ${input.dailyTotal ? 1 : 0}, ${input.days}, ${input.startsOn}, ${input.stake}, ${input.size}, ${now} where (${owns > 0 ? 1 : 0} or not exists (select 1 from ${arenas} where ${ownsOpen(userId)})) and ${affords(userId, karma, input.stake)}`,
      ),
      db.run(
        sql`insert into ${arenaPeople} (arena_id, user_id, joined_at, stake) select ${id}, ${userId}, ${now}, ${input.stake} where exists (select 1 from ${arenas} a where a.id = ${id})`,
      ),
    ]);
    if (made.meta.changes > 0) return { id };
  }
  return lost(db, userId);
}

const cancelling = (db: Db, arenaId: string, today: Day, now: number) =>
  [
    db.run(
      sql`update ${arenaPeople} set payout = stake where arena_id = ${arenaId} and payout is null and ${stillOpen(arenaId)}`,
    ),
    db
      .update(arenas)
      .set({ cancelledAt: now, endedOn: today, winners: 0 })
      .where(and(eq(arenas.id, arenaId), isNull(arenas.endedOn))),
  ] as const;

export async function cancel(db: Db, userId: string, arenaId: string, today: Day, now: number) {
  if (!(await isMember(db, arenaId, userId))) return 'missing';
  const [found] = await settle(db, [arenaId], now);
  if (!found) return 'missing';
  if (found.arena.ownerId !== userId) return 'notOrganizer';
  if (startedSomewhere(found.arena, now)) return 'started';
  await db.batch(cancelling(db, arenaId, today, now));
  return 'cancelled';
}

export async function leave(db: Db, userId: string, arenaId: string, today: Day, now: number) {
  if (!(await isMember(db, arenaId, userId))) return 'missing';
  const [found] = await settle(db, [arenaId], now);
  const me = found?.members.find((m) => m.userId === userId);
  if (!found || !me) return 'missing';
  const { arena } = found;
  const mine = sql`arena_id = ${arenaId} and user_id = ${userId} and ${stillOpen(arenaId)}`;
  const state = phase(arena, today);
  if (state === 'waiting' && arena.ownerId === userId && !startedSomewhere(arena, now)) {
    await db.batch(cancelling(db, arenaId, today, now));
  } else if (state === 'waiting') {
    await db.run(sql`delete from ${arenaPeople} where ${mine}`);
  } else if (state === 'running' && me.outDay === null) {
    const outDay = dayIn(arena, today);
    await db.run(
      sql`update ${arenaPeople} set out_day = ${outDay}, out_on = ${outOn(arena, outDay)}, left_at = ${now} where ${mine} and out_day is null`,
    );
  } else if (state !== 'running') {
    return 'over';
  }
  return 'left';
}

export async function leaveAll(db: Db, userId: string, today: Day, now: number) {
  for (const id of await myOpenArenaIds(db, userId)) await leave(db, userId, id, today, now);
}

export async function arenaNamed(db: Db, code: string) {
  const [row] = await db.select({ name: arenas.name }).from(arenas).where(eq(arenas.code, code));
  return row?.name ?? null;
}
