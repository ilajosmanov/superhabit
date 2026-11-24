export type Tier = 'bronze' | 'silver' | 'gold';
export type Month = string;
export type SeasonMoves = { days: number; net: number };

export const KARMA_PER_DAY = 10;
export const FIRST_SEASON: Month = '2026-11';

export const tierOf = (balance: number): Tier =>
  balance >= 1000 ? 'gold' : balance >= 300 ? 'silver' : 'bronze';

const DROPPED: Record<Tier, { to: Tier; start: number }> = {
  gold: { to: 'silver', start: 300 },
  silver: { to: 'bronze', start: 100 },
  bronze: { to: 'bronze', start: 100 },
};

export function nextMonth(month: Month): Month {
  const date = new Date(`${month}-01T00:00:00Z`);
  date.setUTCMonth(date.getUTCMonth() + 1);
  return date.toISOString().slice(0, 7);
}

export function lastDayOf(month: Month) {
  const date = new Date(`${nextMonth(month)}-01T00:00:00Z`);
  date.setUTCDate(0);
  return date.toISOString().slice(0, 10);
}

export function season(moves: ReadonlyMap<Month, SeasonMoves>, month: Month) {
  let balance = 0;
  let droppedFrom: Tier | null = null;
  for (let at = FIRST_SEASON; at <= month; at = nextMonth(at)) {
    if (at !== FIRST_SEASON) {
      const ended = tierOf(balance);
      droppedFrom = DROPPED[ended].to === ended ? null : ended;
      balance = DROPPED[ended].start;
    }
    const moved = moves.get(at);
    balance = Math.max(0, balance + KARMA_PER_DAY * (moved?.days ?? 0) + (moved?.net ?? 0));
  }
  return { balance, tier: tierOf(balance), droppedFrom };
}
