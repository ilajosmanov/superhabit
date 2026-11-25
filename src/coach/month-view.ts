import { atLimit, held } from './held';
import { goalsOf, MIN_TRAINED_DAYS, type Month } from './month';
import type { Chart } from './review';
import { addDays, dayLabel, daysBetween, mondayOf, type Day } from '@/lib/day';

type Numbers = Month['exercises'][number];

export type Tone = 'up' | 'down' | 'same';
export type Change = { text: string; tone: Tone; spoken: string };
export type CalendarDay = { day: Day; trained: boolean; last: boolean } | null;
export type Cell = 'reached' | 'short' | null;

const MISSED_DAYS = 8;

export function calendarOf({ from, to, trainedOn }: Pick<Month, 'from' | 'to' | 'trainedOn'>) {
  const start = mondayOf(from);
  const weeks = Math.ceil((daysBetween(start, to) + 1) / 7);
  const trained = new Set(trainedOn);
  return Array.from({ length: weeks }, (_, week) =>
    Array.from({ length: 7 }, (_, weekday): CalendarDay => {
      const day = addDays(start, week * 7 + weekday);
      return day < from || day > to ? null : { day, trained: trained.has(day), last: day === to };
    }),
  );
}

export function daysChange(now: number, before: number): Change | null {
  if (before === 0) return null;
  if (now > before)
    return {
      text: `▲ ${now - before} MORE THAN BEFORE`,
      tone: 'up',
      spoken: `${now - before} more than the 30 days before`,
    };
  if (now < before)
    return {
      text: `▼ ${before - now} FEWER THAN BEFORE`,
      tone: 'down',
      spoken: `${before - now} fewer than the 30 days before`,
    };
  return { text: 'SAME AS BEFORE', tone: 'same', spoken: 'as many as the 30 days before' };
}

export function daysSentence(now: number, before: number) {
  if (before === 0) return 'No training in the 30 days before.';
  if (now === before) return 'As many days as the 30 days before.';
  const by = Math.abs(now - before);
  return `${by} ${now > before ? 'more' : 'fewer'} ${by === 1 ? 'day' : 'days'} than the 30 days before.`;
}

function against(now: number, before: number | null, mark = now, allMet = false): Change {
  if (before === null) return { text: 'NEW', tone: 'up', spoken: 'new' };
  if (mark > now)
    return allMet
      ? {
          text: `ALL GOALS MET · WAS ${before}`,
          tone: 'same',
          spoken: `every goal met, was ${before}`,
        }
      : { text: `WAS ${before}`, tone: 'same', spoken: `was ${before}` };
  const was = `was ${before}`;
  if (now > before)
    return {
      text: `▲ ${now - before} · WAS ${before}`,
      tone: 'up',
      spoken: `up ${now - before}, ${was}`,
    };
  if (now < before)
    return {
      text: `▼ ${before - now} · WAS ${before}`,
      tone: 'down',
      spoken: `down ${before - now}, ${was}`,
    };
  return { text: 'SAME AS BEFORE', tone: 'same', spoken: 'the same as before' };
}

export function headlineOf(numbers: Numbers, chart: Chart) {
  const seconds = numbers.unit === 'seconds';
  if (chart === 'missed')
    return {
      n: numbers.missedGoals,
      label: `OF ${goalsOf(numbers)} TIMES`,
      change: { text: 'STOPPED SHORT', tone: 'down' as const, spoken: 'stopped short' },
    };
  if (chart === 'total' || numbers.best === null)
    return {
      n: numbers.total,
      label: seconds ? 'SEC IN ALL' : 'REPS IN ALL',
      change: against(numbers.total, numbers.totalBefore || null),
    };
  return {
    n: numbers.best,
    label: seconds ? 'SEC LONGEST HOLD' : 'BEST SET',
    change: against(
      numbers.best,
      numbers.bestBefore,
      held(numbers.best, numbers.bestBefore, atLimit(numbers)),
      numbers.missedGoals === 0,
    ),
  };
}

export function missedRows({ days }: Numbers) {
  const latest = days.slice(-MISSED_DAYS);
  const sets = Math.max(0, ...latest.map(({ reached }) => reached.length));
  return {
    days: latest,
    rows: Array.from({ length: sets }, (_, set) => ({
      label: `SET ${set + 1}`,
      cells: latest.map(({ reached }): Cell => {
        const one = reached[set];
        return one === undefined ? null : one ? 'reached' : 'short';
      }),
    })),
  };
}

const setsNamed = (sets: number[]) =>
  sets.length === 1 ? `SET ${sets[0]}` : `SETS ${sets.slice(0, -1).join(', ')} AND ${sets.at(-1)}`;

function goalsLine(reached: boolean[], chart: 'best' | 'missed') {
  if (reached.length === 1) return reached[0] ? 'GOAL REACHED' : 'STOPPED SHORT OF THE GOAL';
  const made = reached.flatMap((done, i) => (done ? [i + 1] : []));
  const short = reached.flatMap((done, i) => (done ? [] : [i + 1]));
  if (chart === 'best')
    return short.length === 0
      ? `ALL ${reached.length} GOALS REACHED`
      : `${made.length} OF ${reached.length} GOALS REACHED`;
  if (short.length === 0) return `ALL ${reached.length} SETS REACHED`;
  if (made.length === 0) return `ALL ${reached.length} SETS STOPPED SHORT`;
  return `${setsNamed(made)} REACHED, ${setsNamed(short)} STOPPED SHORT`;
}

export function dayLine(
  numbers: Numbers,
  chart: 'best' | 'missed',
  found: Numbers['days'][number],
) {
  const seconds = numbers.unit === 'seconds';
  const test = numbers.tests.find((one) => one.day === found.day);
  const tested = test
    ? [
        'TEST',
        seconds ? `AS LONG AS YOU CAN: ${test.amount} SEC` : `AS MANY AS YOU CAN: ${test.amount}`,
      ]
    : [];
  const best =
    test?.amount === found.best
      ? []
      : [seconds ? `LONGEST HOLD ${found.best} SEC` : `BEST SET ${found.best}`];
  const goals = found.reached.length ? [goalsLine(found.reached, chart)] : [];
  return [
    dayLabel(found.day),
    ...tested,
    ...(chart === 'best' ? [...best, ...goals] : [...goals, ...best]),
  ].join(' · ');
}

export const plainNote = (numbers: Numbers) =>
  numbers.missedGoals === 0
    ? 'Reached the goal every time'
    : `${numbers.missedGoals} of ${goalsOf(numbers)} times stopped short`;

export function notEnoughLine(trained: number) {
  const left = MIN_TRAINED_DAYS - trained;
  const days = trained === 0 ? `${left} days` : `${left} more ${left === 1 ? 'day' : 'days'}`;
  return `Train on ${days} and your month shows up here: what moved, and what to do next.`;
}
