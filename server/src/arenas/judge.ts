import { arenaPlan, challengeDay, firstToday, lastToday, lengthOf } from '@/arenas/contract';
import { runCalendar, type Version } from '@/challenges/progress';
import { addDays, daysBetween, type Day } from '@/lib/day';
import type { LoggedSet } from '@/workout/plan/logged-set';
import { expand, sessionOn } from '@/workout/plan/plan';
import { isRestDay } from '@/workout/plan/schedule';

import { proofUntil } from '../sync/proof-until';

export type Timing = {
  startsOn: Day;
  days: number;
  endless: boolean;
  endedOn: Day | null;
  cancelled: 'organizer' | 'tooFew' | null;
};
export type Arena = Timing & { plan: unknown; dailyTotal: boolean; judgedThrough: number };
export type Zone = { tz: string; offsetMin: number };
export type Member = { userId: string; stake: number; outDay: number | null; zone: Zone | null };
export type Proof = { id: string; userId: string; day: Day; startedAt: number };
export type Phase = 'waiting' | 'running' | 'judging' | 'ended' | 'cancelled';
export type Verdict = {
  judgedThrough: number;
  outDays: ReadonlyMap<string, number | null>;
  end: {
    endedOn: Day;
    cancelled: boolean;
    winners: number;
    payouts: ReadonlyMap<string, number>;
  } | null;
};

export const dayIn = (arena: Pick<Arena, 'startsOn'>, today: Day) =>
  daysBetween(arena.startsOn, today) + 1;

export function phase(arena: Timing, today: Day): Phase {
  if (arena.cancelled !== null) return 'cancelled';
  if (arena.endedOn !== null) return 'ended';
  const day = dayIn(arena, today);
  return day < 1 ? 'waiting' : day <= lengthOf(arena) ? 'running' : 'judging';
}

const SETTLES_AFTER_MS = 49 * 3_600_000;
export const settledBy = (now: number) =>
  new Date(now - SETTLES_AFTER_MS).toISOString().slice(0, 10);

const FIRST_DEADLINE_AFTER_MS = 22 * 3_600_000;
const IN_FLIGHT_MS = 60_000;
export const closedSomewhereBy = (now: number) =>
  new Date(now - FIRST_DEADLINE_AFTER_MS).toISOString().slice(0, 10);

export const joinOpen = (arena: Timing, today: Day) => {
  const state = phase(arena, today);
  return state === 'waiting' || (state === 'running' && dayIn(arena, today) === 1);
};

export const startedSomewhere = (arena: Timing, now: number) =>
  phase(arena, lastToday(now)) !== 'waiting';
export const startedEverywhere = (arena: Timing, now: number) =>
  phase(arena, firstToday(now)) !== 'waiting';
export const joiningClosedEverywhere = (arena: Timing, now: number) =>
  !joinOpen(arena, firstToday(now));

function winnersOf<M extends Pick<Member, 'outDay'>>(
  arena: Pick<Arena, 'endless'>,
  members: readonly M[],
  endDay: number,
) {
  const lasted = members.filter((m) => m.outDay === null);
  return lasted.length > 0 || !arena.endless ? lasted : members.filter((m) => m.outDay === endDay);
}

export function versionOf(arena: Pick<Arena, 'plan' | 'days' | 'dailyTotal'>): Version | null {
  const plan = arenaPlan(arena);
  return (
    plan && {
      id: 'arena',
      days: arena.days,
      dailyTotal: arena.dailyTotal,
      restartOnMiss: false,
      ...plan,
    }
  );
}

export const restOn = (version: Version, day: number) =>
  isRestDay(version, challengeDay(version, day));

export function passed(
  arena: Pick<Arena, 'startsOn'>,
  version: Version,
  proofs: readonly Proof[],
  sets: ReadonlyMap<string, readonly LoggedSet[]>,
  day: number,
) {
  const number = challengeDay(version, day);
  if (isRestDay(version, number)) return true;
  const date = addDays(arena.startsOn, day - 1);
  const shown = proofs.filter((proof) => proof.day === date);
  const steps = expand(sessionOn(version, number));
  const graded = new Map(
    shown.map((proof) => [
      proof.id,
      (sets.get(proof.id) ?? []).map((set) => {
        const step = steps[set.planStep];
        return step?.exercise === set.exercise ? { ...set, goal: step.goal } : set;
      }),
    ]),
  );
  const { days } = runCalendar(
    {
      run: {
        id: 'arena',
        startedOn: addDays(date, 1 - number),
        endedOn: null,
        endReason: null,
        pinnedVersionId: null,
      },
      version,
      versions: [],
      workouts: shown.map(({ id, startedAt }) => ({
        id,
        day: date,
        startedAt,
        runId: 'arena',
        versionId: 'arena',
        status: 'done',
      })),
      sets: graded,
    },
    date,
  );
  return days.at(-1)?.result.done === true;
}

export const inOn = (member: Pick<Member, 'outDay'>, day: number) =>
  member.outDay === null || member.outDay > day;

function nextDay(arena: Timing & { judgedThrough: number }, now: number) {
  if (arena.endedOn !== null || !joiningClosedEverywhere(arena, now)) return null;
  const final = Math.min(dayIn(arena, settledBy(now)), lengthOf(arena));
  return arena.judgedThrough < final ? arena.judgedThrough + 1 : null;
}

export function lastClosed(arena: Timing & { judgedThrough: number }, now: number) {
  if (arena.endedOn !== null || !joiningClosedEverywhere(arena, now)) return null;
  const last = Math.min(dayIn(arena, closedSomewhereBy(now)), lengthOf(arena));
  return arena.judgedThrough < last ? last : null;
}

function ownDeadlineOuts(
  arena: Arena,
  version: Version,
  members: readonly Member[],
  proofs: readonly Proof[],
  sets: ReadonlyMap<string, readonly LoggedSet[]>,
  last: number,
  now: number,
) {
  const outs = new Map<string, number>();
  for (const m of members) {
    const { zone } = m;
    if (!zone) continue;
    const own = proofs.filter((p) => p.userId === m.userId);
    for (let day = arena.judgedThrough + 1; day <= last && inOn(m, day); day++) {
      const deadline = proofUntil(addDays(arena.startsOn, day - 1), zone.tz, zone.offsetMin);
      if (now <= deadline + IN_FLIGHT_MS) break;
      if (!passed(arena, version, own, sets, day)) {
        outs.set(m.userId, day);
        break;
      }
    }
  }
  return outs;
}

function lastOneIn(
  arena: Arena,
  members: readonly Member[],
  proofs: readonly Proof[],
  sets: ReadonlyMap<string, readonly LoggedSet[]>,
) {
  const stillIn = members.filter((m) => m.outDay === null);
  const [winner] = stillIn;
  if (stillIn.length !== 1 || !winner) return null;
  const through = Math.max(...members.map((m) => m.outDay ?? 0));
  const version = versionOf(arena);
  if (!version) throw new Error('an arena holds a plan its days cannot run');
  const own = proofs.filter((p) => p.userId === winner.userId);
  for (let day = arena.judgedThrough + 1; day <= through; day++) {
    if (!passed(arena, version, own, sets, day)) return null;
  }
  return { winner: winner.userId, endedOn: addDays(arena.startsOn, through - 1) };
}

export function judge(
  arena: Arena,
  members: readonly Member[],
  proofs: readonly Proof[],
  sets: ReadonlyMap<string, readonly LoggedSet[]>,
  now: number,
): Verdict | null {
  if (arena.endedOn !== null || !joiningClosedEverywhere(arena, now)) return null;
  const outDays = new Map(members.map((m) => [m.userId, m.outDay]));
  const ending = (endedOn: Day, cancelled: boolean) => ({
    judgedThrough: arena.judgedThrough,
    outDays,
    end: {
      endedOn,
      cancelled,
      winners: 0,
      payouts: new Map(members.map((m) => [m.userId, cancelled ? m.stake : 0])),
    },
  });
  if (members.length < 2) return ending(arena.startsOn, true);
  const outs = members.map((m) => m.outDay);
  if (!arena.endless && !outs.includes(null)) {
    return ending(addDays(arena.startsOn, Math.max(...outs.map(Number)) - 1), false);
  }
  const alone = lastOneIn(arena, members, proofs, sets);
  if (alone) {
    const pot = members.reduce((sum, m) => sum + m.stake, 0);
    return {
      judgedThrough: arena.judgedThrough,
      outDays,
      end: {
        endedOn: alone.endedOn,
        cancelled: false,
        winners: 1,
        payouts: new Map(members.map((m) => [m.userId, m.userId === alone.winner ? pot : 0])),
      },
    };
  }
  const last = lastClosed(arena, now);
  if (last === null) return null;
  const version = versionOf(arena);
  if (!version) throw new Error('an arena holds a plan its days cannot run');
  const early = ownDeadlineOuts(arena, version, members, proofs, sets, last, now);
  if (early.size > 0) {
    return {
      judgedThrough: arena.judgedThrough,
      outDays: new Map([...outDays, ...early]),
      end: null,
    };
  }
  const day = nextDay(arena, now);
  if (day === null) return null;
  const date = addDays(arena.startsOn, day - 1);
  for (const m of members) {
    const own = proofs.filter((p) => p.userId === m.userId);
    if (inOn(m, day) && !passed(arena, version, own, sets, day)) outDays.set(m.userId, day);
  }
  const judged = members.map((m) => ({ ...m, outDay: outDays.get(m.userId) ?? null }));
  const left = judged.filter((m) => inOn(m, day)).length;
  const decided = left <= 1;
  if (!decided && day < lengthOf(arena)) return { judgedThrough: day, outDays, end: null };
  for (const [userId, at] of outDays) if (at !== null && at > day) outDays.set(userId, null);
  const winners = winnersOf(
    arena,
    members.map((m) => ({ userId: m.userId, outDay: outDays.get(m.userId) ?? null })),
    day,
  ).map((m) => m.userId);
  const pot = members.reduce((sum, m) => sum + m.stake, 0);
  const share = winners.length > 0 ? Math.floor(pot / winners.length) : 0;
  const extra = winners.length > 0 ? pot % winners.length : 0;
  const payoutOf = (userId: string) => {
    const place = winners.indexOf(userId);
    return place === -1 ? 0 : share + (place < extra ? 1 : 0);
  };
  return {
    judgedThrough: day,
    outDays,
    end: {
      endedOn: date,
      cancelled: false,
      winners: winners.length,
      payouts: new Map(members.map((m) => [m.userId, payoutOf(m.userId)])),
    },
  };
}
