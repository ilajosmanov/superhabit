import type { Day } from '@/lib/day';

/**
 * A run on `today` as screens show it: `from` is its day 1 (later than the join day after a restart),
 * `progress` one share per day from then through today.
 */
export type RunView = {
  id: string;
  day: number;
  days: number;
  from: Day;
  progress: readonly number[];
  /** Zero-based positions in this run's current calendar stretch. */
  restDays?: readonly number[];
};

export const doneToday = (run: RunView) => run.progress[run.day - 1] >= 1;
export const restingToday = (run: RunView) => run.restDays?.includes(run.day - 1) ?? false;

/** A share as the page says it, rounded down so a day just short of done never reads 100%. */
// The epsilon undoes float error: 57 of 100 is 0.57, and 0.57 * 100 is 56.99999999999999.
export const percent = (share: number) => `${Math.floor(share * 100 + 1e-9)}%`;

/** Where a run stands today: a scheduled rest, done, a try short of done (started), or no try yet (due). */
export function todayState(run: RunView): 'rest' | 'done' | 'started' | 'due' {
  if (restingToday(run)) return 'rest';
  if (doneToday(run)) return 'done';
  return run.progress[run.day - 1] > 0 ? 'started' : 'due';
}

/** Today's state of a run in words: REST DAY, DONE TODAY, TODAY 64%, DUE TODAY. */
export function todayWord(run: RunView): string {
  const state = todayState(run);
  if (state === 'rest') return 'REST DAY';
  if (state === 'done') return 'DONE TODAY';
  return state === 'started' ? `TODAY ${percent(run.progress[run.day - 1])}` : 'DUE TODAY';
}

/**
 * Day `i` of a run (0 is day 1) in a word: DONE, how much of it (64%), NOT YET for today, MISSED before
 * it, IN 3 DAYS after it.
 */
export function dayWord(run: RunView, i: number) {
  if (run.restDays?.includes(i)) return 'REST DAY';
  const ahead = i - (run.day - 1);
  if (ahead > 0) return `IN ${ahead} ${ahead === 1 ? 'DAY' : 'DAYS'}`;
  const share = run.progress[i];
  if (share >= 1) return 'DONE';
  if (share > 0) return percent(share);
  return ahead === 0 ? 'NOT YET' : 'MISSED';
}
