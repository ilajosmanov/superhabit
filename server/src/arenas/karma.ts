import { TIERS, type Tier } from '@/arenas/contract';
import type { Day } from '@/lib/day';

export type Month = string;
export type Step = { on: Day; karma: number };
export type Paid = Step & { atOnce: boolean };
export type Entry = { on: Day; stake: number; paid: Paid | null };

export const FIRST_SEASON: Month = '2026-11';
const FLOOR = 10;

export const tierOf = (karma: number): Tier =>
  karma >= TIERS.gold ? 'gold' : karma >= TIERS.silver ? 'silver' : 'bronze';

const DROPPED: Record<Tier, { to: Tier; start: number }> = {
  gold: { to: 'silver', start: TIERS.silver },
  silver: { to: 'bronze', start: 100 },
  bronze: { to: 'bronze', start: 100 },
};

export function nextMonth(month: Month): Month {
  const date = new Date(`${month}-01T00:00:00Z`);
  date.setUTCMonth(date.getUTCMonth() + 1);
  return date.toISOString().slice(0, 7);
}

const reservedOn = (entries: readonly Entry[], day: Day) =>
  entries
    .filter((e) => e.on < day && (e.paid === null || e.paid.on >= day))
    .reduce((sum, e) => sum + e.stake, 0);

const upTo = (on: Day, today: Day) => (on < today ? on : today);

const asOf = (entry: Entry, today: Day): Entry => {
  const { paid } = entry;
  return {
    on: upTo(entry.on, today),
    stake: entry.stake,
    paid:
      paid === null || (!paid.atOnce && paid.on > today)
        ? null
        : { ...paid, on: upTo(paid.on, today) },
  };
};

export function season(earnedEver: readonly Step[], entriesEver: readonly Entry[], today: Day) {
  const month = today.slice(0, 7);
  const earned = earnedEver.filter((step) => step.on <= today);
  const entries = entriesEver.map((entry) => asOf(entry, today));
  const steps = [
    ...earned.map((step) => ({ ...step, gain: true })),
    ...entries.flatMap((e) => [
      { on: e.on, karma: -e.stake, gain: false },
      ...(e.paid ? [{ ...e.paid, gain: true }] : []),
    ]),
  ].toSorted(
    (a, b) => a.on.localeCompare(b.on) || Number(b.gain) - Number(a.gain) || b.karma - a.karma,
  );
  let free = FLOOR;
  let droppedFrom: Tier | null = null;
  for (let at = FIRST_SEASON; at <= month; at = nextMonth(at)) {
    if (at !== FIRST_SEASON) {
      const ended = tierOf(free + reservedOn(entries, `${at}-01`));
      droppedFrom = DROPPED[ended].to === ended ? null : ended;
      free = DROPPED[ended].start;
    }
    for (const step of steps) {
      if (!step.on.startsWith(at)) continue;
      free = step.gain ? Math.max(FLOOR, free + step.karma) : free + step.karma;
    }
  }
  const reserved = reservedOn(entries, `${nextMonth(month)}-01`);
  return { free, reserved, tier: tierOf(free + reserved), droppedFrom };
}
