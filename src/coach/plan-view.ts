import type { Suggestion } from './challenge';
import type { Report } from './report';
import { rungCount } from '@/workout/plan/resolve';

export function planNote({ plan }: Suggestion, daysAWeek: number) {
  const week = daysAWeek === 7 ? 'EVERY DAY' : `${daysAWeek} A WEEK`;
  const day =
    plan.shape === 'ladder'
      ? `${rungCount({ shape: plan.order, top: plan.top })} RUNGS`
      : plan.rounds === 1
        ? '1 ROUND'
        : `${plan.rounds} ROUNDS`;
  return `${week} · ${day}`;
}

export function picking(
  count: number,
  started: Readonly<Record<string, string>>,
  off: readonly number[],
) {
  const open = Array.from({ length: count }, (_, i) => i).filter((i) => !started[i]);
  return {
    open,
    picked: open.filter((i) => !off.includes(i)),
    anyAdded: open.length < count,
  };
}

export type Unticked = { plan: string; off: readonly number[] };

const planOf = ({ writtenOn, review, next }: Report) => JSON.stringify([writtenOn, review, next]);

export const untickedIn = (unticked: Unticked | null, report: Report) =>
  unticked?.plan === planOf(report) ? unticked.off : [];

export function flipIn(unticked: Unticked | null, report: Report, suggestion: number): Unticked {
  const off = untickedIn(unticked, report);
  return {
    plan: planOf(report),
    off: off.includes(suggestion) ? off.filter((one) => one !== suggestion) : [...off, suggestion],
  };
}

export const addLabel = (count: number) =>
  count === 0 ? 'Pick at least one' : `Add ${count} to my challenges`;

export const addedText = (count: number) =>
  `${count} ${count === 1 ? 'challenge' : 'challenges'} added. Day 1 is today.`;
