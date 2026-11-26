import { arenaChallenge } from './arena-view';
import { ENDLESS_DAYS, MAX_SIZE, MAX_STAKE, MIN_SIZE, MIN_STAKE, type Detail } from './contract';
import { toEntry, type CatalogEntry } from '@/challenges/catalog';
import type { Challenge } from '@/workout/plan/plan';

export type Pickable = { entry: CatalogEntry; challenge: Challenge; note?: string };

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

export const lengthNote = (days: number | null) =>
  `Off: ends after ${days === null ? 'the last day' : `${days} days`}, everyone still in splits the pot.\nOn: repeats until one is left, at most ${ENDLESS_DAYS} days.`;

export const potLine = (stake: number, size: number) => ({
  line: `Up to ${stake * size} in the pot`,
  sub: `${size} × ${stake}, YOU INCLUDED`,
});
