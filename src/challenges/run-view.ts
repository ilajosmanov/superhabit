import { t } from 'i18next';
import type { Day } from '@/lib/day';

export type RunView = {
  id: string;
  day: number;
  days: number;
  from: Day;
  progress: readonly number[];
  restDays?: readonly number[];
};

export const doneToday = (run: RunView) => run.progress[run.day - 1] >= 1;
export const restingToday = (run: RunView) => run.restDays?.includes(run.day - 1) ?? false;

export const percent = (share: number) => `${Math.floor(share * 100 + 1e-9)}%`;

export function todayState(run: RunView): 'rest' | 'done' | 'started' | 'due' {
  if (restingToday(run)) return 'rest';
  if (doneToday(run)) return 'done';
  return run.progress[run.day - 1] > 0 ? 'started' : 'due';
}

export function todayWord(run: RunView): string {
  const state = todayState(run);
  if (state === 'rest') return t('challenges:run.restDay');
  if (state === 'done') return t('challenges:run.doneToday');
  return state === 'started'
    ? t('challenges:run.todayShare', { percent: percent(run.progress[run.day - 1]) })
    : t('challenges:run.dueToday');
}

export function dayWord(run: RunView, i: number) {
  if (run.restDays?.includes(i)) return t('challenges:run.restDay');
  const ahead = i - (run.day - 1);
  if (ahead > 0) return t('challenges:run.inDays', { count: ahead });
  const share = run.progress[i];
  if (share >= 1) return t('challenges:run.done');
  if (share > 0) return percent(share);
  return ahead === 0 ? t('challenges:run.notYet') : t('challenges:run.missed');
}
