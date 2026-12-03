import { describe, expect, it } from 'vite-plus/test';

import { addDays } from '@/lib/day';
import type { LoggedSet } from '@/workout/plan/logged-set';
import {
  joiningClosedEverywhere,
  judge,
  phase,
  startedSomewhere,
  type Arena,
  type Member,
  type Proof,
  type Verdict,
} from './judge';

const plan = [{ steps: [{ exercise: 'squat', goal: { type: 'reps', n: 10 } }], rounds: 1 }];
const fixed: Arena = {
  startsOn: '2026-12-01',
  days: 7,
  endless: false,
  dailyTotal: false,
  plan,
  endedOn: null,
  cancelled: null,
  judgedThrough: 0,
};
const lastOne: Arena = { ...fixed, endless: true };
const at = (iso: string) => Date.parse(iso);

const member = (
  userId: string,
  stake = 50,
  outDay: number | null = null,
  zone: Member['zone'] = null,
): Member => ({ userId, stake, outDay, zone });

let proofs: Proof[] = [];
let sets = new Map<string, LoggedSet[]>();
function trained(userId: string, day: string, { reps = 10, goal = 10, hour = 8 } = {}) {
  const id = `${userId}-${day}-${proofs.length}`;
  const start = at(`${day}T${String(hour).padStart(2, '0')}:00:00Z`);
  proofs.push({ id, userId, day, startedAt: start });
  sets.set(id, [
    {
      id: `${id}-set`,
      workoutId: id,
      planStep: 0,
      exercise: 'squat',
      goal: { type: 'reps', n: goal },
      reps,
      heldMs: 0,
      startedAt: start,
      endedAt: start + 60_000,
    },
  ]);
}
const reset = () => {
  proofs = [];
  sets = new Map();
};
function judgeAll(arena: Arena, members: readonly Member[], now: number): Verdict {
  let verdict: Verdict = {
    judgedThrough: arena.judgedThrough,
    outDays: new Map(members.map((m) => [m.userId, m.outDay])),
    end: null,
  };
  let at = arena;
  for (let next = judge(at, members, proofs, sets, now); next;) {
    verdict = next;
    at = { ...at, judgedThrough: next.judgedThrough, endedOn: next.end?.endedOn ?? null };
    const people = members.map((m) => ({ ...m, outDay: next?.outDays.get(m.userId) ?? null }));
    next = judge(at, people, proofs, sets, now);
  }
  return verdict;
}
const days = (from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, i) => `2026-12-${String(from + i).padStart(2, '0')}`);

describe('judge', () => {
  it('keeps people in who trained, and puts out on day 2 who missed it once it settled', () => {
    reset();
    for (const who of ['ann', 'cat']) for (const day of days(1, 2)) trained(who, day);
    trained('bob', '2026-12-01');
    const people = [member('ann'), member('bob'), member('cat')];
    const verdict = judgeAll(fixed, people, at('2026-12-04T01:00Z'));
    expect(Object.fromEntries(verdict.outDays)).toEqual({ ann: null, bob: 2, cat: null });
    expect(verdict.end).toBeNull();
  });

  it('judges each day once, the day after the last judged one, whatever proof of earlier days is left', () => {
    reset();
    for (const who of ['ann', 'cat']) trained(who, '2026-12-02');
    const people = [member('ann'), member('bob'), member('cat')];
    const now = at('2026-12-04T01:00Z');
    expect(judge({ ...fixed, judgedThrough: 1 }, people, proofs, sets, now)).toEqual({
      judgedThrough: 2,
      outDays: new Map([
        ['ann', null],
        ['bob', 2],
        ['cat', null],
      ]),
      end: null,
    });
    expect(judge({ ...fixed, judgedThrough: 2 }, people, proofs, sets, now)).toBeNull();
  });

  it('leaves the same missed day unjudged until an hour after noon next day has passed everywhere', () => {
    reset();
    trained('ann', '2026-12-01');
    const people = [member('ann'), member('bob')];
    const before = judgeAll(fixed, people, at('2026-12-03T00:59:59.999Z'));
    expect(Object.fromEntries(before.outDays)).toEqual({ ann: null, bob: null });
    const after = judgeAll(fixed, people, at('2026-12-03T01:00Z'));
    expect(Object.fromEntries(after.outDays)).toEqual({ ann: null, bob: 1 });
  });

  it("judges against the arena's goal, not the goal the phone logged", () => {
    reset();
    trained('ann', '2026-12-01', { reps: 5, goal: 5 });
    trained('bob', '2026-12-01');
    const verdict = judgeAll(fixed, [member('ann'), member('bob')], at('2026-12-03T01:00Z'));
    expect(verdict.outDays.get('ann')).toBe(1);
  });

  it('cancels with fewer than 2 people once joining closed in every zone, returning the stake', () => {
    reset();
    expect(judgeAll(fixed, [member('ann')], at('2026-12-02T11:59Z')).end).toBeNull();
    expect(judgeAll(fixed, [member('ann')], at('2026-12-02T12:00Z')).end).toEqual({
      endedOn: '2026-12-01',
      cancelled: true,
      winners: 0,
      payouts: new Map([['ann', 50]]),
    });
  });

  it('splits the pot among those still in after the last day, the leftover to the earliest joiners', () => {
    reset();
    for (const who of ['ann', 'bob']) for (const day of days(1, 7)) trained(who, day);
    const people = [member('ann'), member('bob'), member('cat'), member('dan', 50, 3)];
    expect(judgeAll(fixed, people, at('2026-12-08T23:00Z')).end).toBeNull();
    const verdict = judgeAll(fixed, people, at('2026-12-09T01:00Z'));
    expect(verdict.end?.endedOn).toBe('2026-12-07');
    expect(Object.fromEntries(verdict.end?.payouts ?? [])).toEqual({
      ann: 100,
      bob: 100,
      cat: 0,
      dan: 0,
    });
    const three = [member('ann', 10), member('bob', 10), member('cat', 10), member('dan', 10)];
    for (const day of days(1, 7)) trained('cat', day);
    const uneven = judgeAll(fixed, three, at('2026-12-09T01:00Z'));
    expect(Object.fromEntries(uneven.end?.payouts ?? [])).toEqual({
      ann: 14,
      bob: 13,
      cat: 13,
      dan: 0,
    });
  });

  it('ends a fixed arena early when one is left, the pot to them', () => {
    reset();
    for (const day of days(1, 3)) trained('ann', day);
    for (const day of days(1, 2)) trained('bob', day);
    const people = [member('ann'), member('bob'), member('cat', 50, 1)];
    const verdict = judgeAll(fixed, people, at('2026-12-20T01:00Z'));
    expect(verdict.end).toEqual({
      endedOn: '2026-12-03',
      cancelled: false,
      winners: 1,
      payouts: new Map([
        ['ann', 150],
        ['bob', 0],
        ['cat', 0],
      ]),
    });
    expect(Object.fromEntries(verdict.outDays)).toEqual({ ann: null, bob: 3, cat: 1 });
  });

  it('ends at once when one is left who proved every day the others were in, without waiting for the day to settle', () => {
    reset();
    for (const day of days(1, 3)) trained('ann', day);
    const people = [member('ann'), member('bob', 50, 3), member('cat', 50, 1)];
    const now = at('2026-12-03T00:00Z');
    expect(judge(fixed, people, proofs, sets, now)?.end).toEqual({
      endedOn: '2026-12-03',
      cancelled: false,
      winners: 1,
      payouts: new Map([
        ['ann', 150],
        ['bob', 0],
        ['cat', 0],
      ]),
    });
    expect(judge(lastOne, people, proofs, sets, now)?.end?.winners).toBe(1);
  });

  it('waits for the clock while the last one in has not proved the day the last other went out', () => {
    reset();
    for (const day of days(1, 2)) trained('ann', day);
    const people = [member('ann'), member('bob', 50, 3), member('cat', 50, 1)];
    expect(
      judge({ ...fixed, judgedThrough: 2 }, people, proofs, sets, at('2026-12-04T00:00Z')),
    ).toBeNull();
  });

  it('ends a fixed arena paying nobody when the last ones miss the same day', () => {
    reset();
    for (const who of ['ann', 'bob']) trained(who, '2026-12-01');
    const verdict = judgeAll(fixed, [member('ann'), member('bob')], at('2026-12-20T01:00Z'));
    expect(verdict.end?.endedOn).toBe('2026-12-02');
    expect(verdict.end?.winners).toBe(0);
    expect(Object.fromEntries(verdict.outDays)).toEqual({ ann: 2, bob: 2 });
  });

  it('runs ∞ across the month turn to day 90 at most, then splits the whole pot among those still in', () => {
    reset();
    const ninety = Array.from({ length: 90 }, (_, i) => addDays('2026-12-01', i));
    for (const who of ['ann', 'bob']) for (const day of ninety) trained(who, day);
    const people = [member('ann'), member('bob'), member('cat')];
    expect(judgeAll(lastOne, people, at('2027-03-02T00:59Z')).end).toBeNull();
    const verdict = judgeAll(lastOne, people, at('2027-03-02T01:00Z'));
    expect(verdict.end?.endedOn).toBe('2027-02-28');
    expect(verdict.judgedThrough).toBe(90);
    expect(Object.fromEntries(verdict.end?.payouts ?? [])).toEqual({ ann: 75, bob: 75, cat: 0 });
  });

  it('never puts anyone out on a rest day of the challenge, in every ∞ cycle', () => {
    reset();
    const week = {
      ...lastOne,
      plan: {
        type: 'scheduled',
        session: plan,
        schedule: ['training', 'rest', 'training', 'training', 'training', 'rest', 'training'],
      },
    };
    const rest = new Set([2, 6, 9, 13]);
    for (const n of Array.from({ length: 14 }, (_, i) => i + 1)) {
      const day = addDays('2026-12-01', n - 1);
      if (!rest.has(n)) trained('ann', day);
      if (!rest.has(n) && n !== 14) trained('bob', day);
    }
    const verdict = judgeAll(week, [member('ann'), member('bob')], at('2026-12-17T01:00Z'));
    expect(Object.fromEntries(verdict.outDays)).toEqual({ ann: null, bob: 14 });
    expect(verdict.end?.payouts.get('ann')).toBe(100);
  });

  it("restarts the challenge's numbers each ∞ cycle and grades the day against them", () => {
    reset();
    const growing = {
      ...lastOne,
      days: 2,
      plan: [
        { steps: [{ exercise: 'squat', goal: { type: 'reps', n: 10, last: 15 } }], rounds: 1 },
      ],
    };
    for (const who of ['ann', 'cat']) {
      trained(who, '2026-12-01');
      trained(who, '2026-12-02', { reps: 15, goal: 15 });
      trained(who, '2026-12-03');
    }
    for (const day of days(1, 3)) trained('bob', day);
    const people = [member('ann'), member('bob'), member('cat')];
    const verdict = judgeAll(growing, people, at('2026-12-05T01:00Z'));
    expect(verdict.judgedThrough).toBe(3);
    expect(Object.fromEntries(verdict.outDays)).toEqual({ ann: null, bob: 2, cat: null });
  });

  it("passes a daily-total day once the day's sets reach the goal together", () => {
    reset();
    const total = { ...fixed, dailyTotal: true };
    trained('ann', '2026-12-01', { reps: 6, hour: 8 });
    trained('ann', '2026-12-01', { reps: 4, hour: 9 });
    trained('bob', '2026-12-01', { reps: 6, hour: 8 });
    trained('cat', '2026-12-01', { reps: 10, hour: 8 });
    const people = [member('ann'), member('bob'), member('cat')];
    const verdict = judgeAll(total, people, at('2026-12-03T01:00Z'));
    expect(Object.fromEntries(verdict.outDays)).toEqual({ ann: null, bob: 1, cat: null });
  });

  it('gives everyone their stake back when nobody dropped', () => {
    reset();
    for (const who of ['ann', 'bob']) for (const day of days(1, 7)) trained(who, day);
    const verdict = judgeAll(fixed, [member('ann'), member('bob')], at('2026-12-20T01:00Z'));
    expect(Object.fromEntries(verdict.end?.payouts ?? [])).toEqual({ ann: 50, bob: 50 });
  });

  it('ends last one standing when one is left, the pot to them', () => {
    reset();
    for (const day of days(1, 4)) trained('ann', day);
    for (const day of days(1, 2)) trained('bob', day);
    trained('cat', '2026-12-01');
    const people = [member('ann'), member('bob'), member('cat')];
    const verdict = judgeAll(lastOne, people, at('2026-12-10T01:00Z'));
    expect(verdict.end).toEqual({
      endedOn: '2026-12-03',
      cancelled: false,
      winners: 1,
      payouts: new Map([
        ['ann', 150],
        ['bob', 0],
        ['cat', 0],
      ]),
    });
    expect(Object.fromEntries(verdict.outDays)).toEqual({ ann: null, bob: 3, cat: 2 });
  });

  it('puts someone out on the first day they missed once their own deadline passed, before the day settles everywhere', () => {
    reset();
    for (const who of ['kir', 'ber', 'far']) trained(who, '2026-12-01');
    const people = [
      member('kir', 50, null, { tz: 'Pacific/Kiritimati', offsetMin: 840 }),
      member('ber', 50, null, { tz: 'Europe/Berlin', offsetMin: 60 }),
      member('far'),
    ];
    const verdict = judgeAll(fixed, people, at('2026-12-02T22:05Z'));
    expect(verdict.judgedThrough).toBe(0);
    expect(Object.fromEntries(verdict.outDays)).toEqual({ kir: 2, ber: null, far: null });
  });

  it('splits last one standing among the last people when they all miss the same day', () => {
    reset();
    for (const who of ['ann', 'bob']) for (const day of days(1, 2)) trained(who, day);
    const people = [member('ann'), member('bob'), member('cat', 50, 1)];
    const verdict = judgeAll(lastOne, people, at('2026-12-10T01:00Z'));
    expect(verdict.end?.endedOn).toBe('2026-12-03');
    expect(Object.fromEntries(verdict.end?.payouts ?? [])).toEqual({ ann: 75, bob: 75, cat: 0 });
  });

  it('pays last one standing to someone who left after outlasting everyone', () => {
    reset();
    trained('ann', '2026-12-01');
    const people = [member('ann', 50, 2), member('bob')];
    const verdict = judgeAll(lastOne, people, at('2026-12-10T01:00Z'));
    expect(verdict.end?.endedOn).toBe('2026-12-01');
    expect(Object.fromEntries(verdict.outDays)).toEqual({ ann: null, bob: 1 });
    expect(Object.fromEntries(verdict.end?.payouts ?? [])).toEqual({ ann: 100, bob: 0 });
  });

  it('puts someone who left out on the earlier day they missed, tying last one standing', () => {
    reset();
    for (const who of ['ann', 'bob']) trained(who, '2026-12-01');
    const people = [member('ann', 50, 3), member('bob')];
    const verdict = judgeAll(lastOne, people, at('2026-12-10T01:00Z'));
    expect(verdict.end?.endedOn).toBe('2026-12-02');
    expect(Object.fromEntries(verdict.outDays)).toEqual({ ann: 2, bob: 2 });
    expect(Object.fromEntries(verdict.end?.payouts ?? [])).toEqual({ ann: 50, bob: 50 });
  });
});

describe('phase', () => {
  it('is per caller: waiting before their start day, running through the last, then judging', () => {
    expect(phase(fixed, '2026-11-30')).toBe('waiting');
    expect(phase(fixed, '2026-12-01')).toBe('running');
    expect(phase(fixed, '2026-12-07')).toBe('running');
    expect(phase(fixed, '2026-12-08')).toBe('judging');
    expect(phase(lastOne, '2027-02-28')).toBe('running');
    expect(phase(lastOne, '2027-03-01')).toBe('judging');
    expect(phase({ ...fixed, endedOn: '2026-12-07' }, '2026-12-08')).toBe('ended');
    expect(phase({ ...fixed, endedOn: '2026-12-01', cancelled: 'tooFew' }, '2026-12-08')).toBe(
      'cancelled',
    );
  });

  it('lets the organizer cancel until the first zone starts, and closes joining once day 1 ends in the last', () => {
    expect(startedSomewhere(fixed, at('2026-11-30T09:59Z'))).toBe(false);
    expect(startedSomewhere(fixed, at('2026-11-30T10:00Z'))).toBe(true);
    expect(joiningClosedEverywhere(fixed, at('2026-12-02T11:59Z'))).toBe(false);
    expect(joiningClosedEverywhere(fixed, at('2026-12-02T12:00Z'))).toBe(true);
  });
});
