import { MIN_TRAINED_DAYS, WINDOW } from './month';
import type { Report } from './report';
import { addDays, daysBetween, type Day } from '@/lib/day';

export const FRESH_DAYS = 28;

export type Entry = { kind: 'quiet' } | { kind: 'early'; trained: number } | { kind: 'ready' };

export function entryOf({
  paid,
  alive,
  report,
  today,
}: {
  paid: boolean;
  alive: Iterable<Day>;
  report: Report | null;
  today: Day;
}): Entry {
  if (!paid || (report && daysBetween(report.writtenOn, today) < FRESH_DAYS))
    return { kind: 'quiet' };
  const from = addDays(today, 1 - WINDOW);
  const trained = new Set([...alive].filter((day) => day >= from && day <= today)).size;
  if (trained >= MIN_TRAINED_DAYS) return { kind: 'ready' };
  return report ? { kind: 'quiet' } : { kind: 'early', trained };
}
