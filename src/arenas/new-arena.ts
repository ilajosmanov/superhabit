import { arenaChallenge, longDate } from './arena-view';
import { ENDLESS_DAYS, MAX_SIZE, MAX_STAKE, MIN_SIZE, MIN_STAKE, type Detail } from './contract';
import { toEntry, type CatalogEntry } from '@/challenges/catalog';
import type { Day } from '@/lib/day';
import type { Challenge } from '@/workout/plan/plan';

export type Pickable = { entry: CatalogEntry; challenge: Challenge };

const fives = (n: number) => Math.floor(n / 5) * 5;

export const stakeCap = (free: number) => fives(Math.min(free, MAX_STAKE));

export const stakeFor = (free: number, wanted: number) =>
  Math.max(MIN_STAKE, fives(Math.min(free, wanted, MAX_STAKE)));

export const sizeFor = (wanted: number) => Math.min(MAX_SIZE, Math.max(MIN_SIZE, wanted));

export function rematch(from: Detail, free: number) {
  const challenge = arenaChallenge(from);
  const pick: Pickable | null = challenge && { entry: toEntry(from.id, challenge), challenge };
  return {
    pick,
    endless: from.endless,
    public: from.public,
    stake: stakeFor(free, from.stake),
    size: sizeFor(from.size),
  };
}

export const ENDINGS = ['Fixed days', 'Last one standing'] as const;

export const endingNote = (endless: boolean, end: { days: number; on: Day } | null) =>
  endless
    ? `The challenge repeats until one is left, ${ENDLESS_DAYS} days at most. The last one takes the pot.`
    : end
      ? `Ends after ${end.days === 1 ? '1 day' : `${end.days} days`}, or sooner once one is left, who takes the pot. Everyone still in on ${longDate(end.on)} splits it.`
      : 'Ends sooner once one is left, who takes the pot. Everyone still in on the last day splits it.';

export const AUDIENCES = ['Anyone', 'Link only'] as const;

export const audienceNote = (listed: boolean) =>
  listed ? 'Listed under Public arenas.' : 'Only people with the link can find it.';

export const potLine = (stake: number, size: number) => ({
  line: `Up to ${stake * size} in the pot`,
  sub: `${size} × ${stake}, YOU INCLUDED`,
});
