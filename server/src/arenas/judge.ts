import { runCalendar, type Version } from '@/challenges/progress';
import { addDays, daysBetween, type Day } from '@/lib/day';
import type { LoggedSet } from '@/workout/plan/logged-set';
import { expand, MAX_DAYS, readChallengePlan, sessionOn } from '@/workout/plan/plan';
import { isRestDay } from '@/workout/plan/schedule';

export type Timing = {
  startsOn: Day;
  days: number | null;
  endedOn: Day | null;
  cancelledAt: number | null;
};
export type Arena = Timing & { plan: unknown; dailyTotal: boolean; judgedThrough: number };
export type Member = { userId: string; stake: number; outDay: number | null };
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

// shortcut: a last-one-standing arena is judged on a plan MAX_DAYS long and ends like a fixed one after
// that day; make plans repeat if an arena ever runs a year.
export const lengthOf = (arena: Pick<Arena, 'days'>) => arena.days ?? MAX_DAYS;

export const dayIn = (arena: Pick<Arena, 'startsOn'>, today: Day) =>
  daysBetween(arena.startsOn, today) + 1;

export function phase(arena: Timing, today: Day): Phase {
  if (arena.cancelledAt !== null) return 'cancelled';
  if (arena.endedOn !== null) return 'ended';
  const day = dayIn(arena, today);
  return day < 1 ? 'waiting' : day <= lengthOf(arena) ? 'running' : 'judging';
}

const dateOf = (now: number) => new Date(now).toISOString().slice(0, 10);
const SETTLES_AFTER_MS = 49 * 3_600_000;
const todayIn = (now: number, offsetHours: number) => dateOf(now + offsetHours * 3_600_000);
export const latestToday = (now: number) => todayIn(now, -12);
export const settledBy = (now: number) => dateOf(now - SETTLES_AFTER_MS);

export const joinOpen = (arena: Timing, today: Day) => {
  const state = phase(arena, today);
  return state === 'waiting' || (state === 'running' && dayIn(arena, today) === 1);
};

export const startedSomewhere = (arena: Timing, now: number) =>
  phase(arena, todayIn(now, 14)) !== 'waiting';
export const joiningClosedEverywhere = (arena: Timing, now: number) =>
  !joinOpen(arena, latestToday(now));

function winnersOf<M extends Pick<Member, 'outDay'>>(
  arena: Pick<Arena, 'days'>,
  members: readonly M[],
  endDay: number,
) {
  const lasted = members.filter((m) => m.outDay === null);
  return lasted.length > 0 || arena.days !== null
    ? lasted
    : members.filter((m) => m.outDay === endDay);
}

export const arenaPlan = (arena: Pick<Arena, 'plan' | 'days' | 'dailyTotal'>) =>
  readChallengePlan(arena.plan, lengthOf(arena), arena.dailyTotal);

function versionOf(arena: Arena): Version {
  const plan = arenaPlan(arena);
  if (!plan) throw new Error('an arena holds a plan its days cannot run');
  return {
    id: 'arena',
    days: lengthOf(arena),
    dailyTotal: arena.dailyTotal,
    restartOnMiss: false,
    ...plan,
  };
}

export function passedDays(
  arena: Arena,
  proofs: readonly Proof[],
  sets: ReadonlyMap<string, readonly LoggedSet[]>,
  through: Day,
): ReadonlySet<number> {
  const version = versionOf(arena);
  const graded = new Map(
    proofs.map((proof) => {
      const day = daysBetween(arena.startsOn, proof.day) + 1;
      const steps =
        day >= 1 && day <= version.days && !isRestDay(version, day)
          ? expand(sessionOn(version, day))
          : null;
      const logged = sets.get(proof.id) ?? [];
      return [
        proof.id,
        logged.map((set) => {
          const step = steps?.[set.planStep];
          return step?.exercise === set.exercise ? { ...set, goal: step.goal } : set;
        }),
      ];
    }),
  );
  const { days } = runCalendar(
    {
      run: {
        id: 'arena',
        startedOn: arena.startsOn,
        endedOn: null,
        endReason: null,
        pinnedVersionId: null,
      },
      version,
      versions: [],
      workouts: proofs.map(({ id, day, startedAt }) => ({
        id,
        day,
        startedAt,
        runId: 'arena',
        versionId: 'arena',
        status: 'done',
      })),
      sets: graded,
    },
    through,
  );
  return new Set(days.flatMap((d) => (d.result.done || d.result.rest ? [d.number] : [])));
}

export const inOn = (member: Pick<Member, 'outDay'>, day: number) =>
  member.outDay === null || member.outDay > day;

export function nextDay(arena: Timing & { judgedThrough: number }, now: number) {
  if (arena.endedOn !== null || !joiningClosedEverywhere(arena, now)) return null;
  const final = Math.min(dayIn(arena, settledBy(now)), lengthOf(arena));
  return arena.judgedThrough < final ? arena.judgedThrough + 1 : null;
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
  if (members.length < 2) {
    return {
      judgedThrough: arena.judgedThrough,
      outDays,
      end: {
        endedOn: arena.startsOn,
        cancelled: true,
        winners: 0,
        payouts: new Map(members.map((m) => [m.userId, m.stake])),
      },
    };
  }
  const day = nextDay(arena, now);
  if (day === null) return null;
  const date = addDays(arena.startsOn, day - 1);
  for (const m of members) {
    const own = proofs.filter((p) => p.userId === m.userId && p.day === date);
    if (inOn(m, day) && !passedDays(arena, own, sets, date).has(day)) outDays.set(m.userId, day);
  }
  const judged = members.map((m) => ({ ...m, outDay: outDays.get(m.userId) ?? null }));
  const lastStanding = arena.days === null && judged.filter((m) => inOn(m, day)).length <= 1;
  if (!lastStanding && day < lengthOf(arena)) return { judgedThrough: day, outDays, end: null };
  for (const [userId, at] of outDays) if (at !== null && at > day) outDays.set(userId, null);
  const winners = winnersOf(
    arena,
    members.map((m) => ({ userId: m.userId, outDay: outDays.get(m.userId) ?? null })),
    day,
  ).map((m) => m.userId);
  const pot = members.reduce((sum, m) => sum + m.stake, 0);
  const share = winners.length > 0 ? Math.floor(pot / winners.length) : 0;
  return {
    judgedThrough: day,
    outDays,
    end: {
      endedOn: date,
      cancelled: false,
      winners: winners.length,
      payouts: new Map(members.map((m) => [m.userId, winners.includes(m.userId) ? share : 0])),
    },
  };
}
