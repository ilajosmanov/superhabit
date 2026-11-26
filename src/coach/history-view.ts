import type { History } from './history';
import type { Tone } from './month-view';
import type { ExerciseId } from '@/exercises/registry';
import { dateParts, MONTH_NAMES } from '@/lib/day';

type Month = History['months'][number];

export const RANGES = ['3 months', '6 months', 'Year', 'All'] as const;
export type Range = (typeof RANGES)[number];

const LENGTH: Record<Range, number | null> = {
  '3 months': 3,
  '6 months': 6,
  Year: 12,
  All: null,
};
const MOST_BARS = 12;
const GREW = 1.5;

const indexOf = (month: string) => Number(month.slice(0, 4)) * 12 + Number(month.slice(5, 7)) - 1;
const monthAt = (index: number) =>
  `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, '0')}`;
export const shortName = (month: string) => dateParts(`${month}-01`).month;
export const longName = (month: string) => MONTH_NAMES[indexOf(month) % 12] ?? '';

const empty = (month: string): Month => ({
  month,
  trainedDays: 0,
  workouts: 0,
  reps: 0,
  heldSeconds: 0,
  exercises: [],
});

function spanOf(first: string, last: string) {
  const year = (month: string) => month.slice(0, 4);
  if (first === last) return `${shortName(last)} ${year(last)}`;
  return year(first) === year(last)
    ? `${shortName(first)} – ${shortName(last)} ${year(last)}`
    : `${shortName(first)} ${year(first)} – ${shortName(last)} ${year(last)}`;
}

function movesOf(months: readonly Month[]) {
  const exercises = [...new Set(months.flatMap((one) => one.exercises.map((e) => e.exercise)))];
  return exercises.flatMap((exercise: ExerciseId) => {
    const points = months.flatMap((one, at) => {
      const found = one.exercises.find((e) => e.exercise === exercise);
      return found && found.best > 0 ? [{ at, best: found.best, unit: found.unit }] : [];
    });
    const first = points[0];
    const last = points.at(-1);
    if (!first || !last) return [];
    const from = first.best;
    const to = last.best;
    const tone: Tone = to > from ? 'up' : to < from ? 'down' : 'same';
    return [
      {
        exercise,
        unit: last.unit,
        from,
        to,
        gain:
          to / from >= GREW
            ? `× ${(to / from).toFixed(1)}`
            : to === from
              ? 'SAME'
              : to > from
                ? `+ ${to - from}`
                : `− ${from - to}`,
        tone,
        points: points.map(({ at, best }) => ({ at, best })),
      },
    ];
  });
}

export function rangeOf(history: History, range: Range, current: string) {
  const byMonth = new Map(history.months.map((one) => [one.month, one]));
  const earliest = history.months.map(({ month }) => month).sort()[0] ?? current;
  const span = LENGTH[range];
  const first = Math.min(indexOf(earliest), indexOf(current));
  const start = span === null ? first : Math.max(first, indexOf(current) - span + 1);
  const months = Array.from({ length: indexOf(current) - start + 1 }, (_, i) => {
    const month = monthAt(start + i);
    return byMonth.get(month) ?? empty(month);
  });
  const nowAt = months.findLastIndex((one) => one.exercises.length > 0);
  const sum = (key: 'trainedDays' | 'reps' | 'heldSeconds' | 'workouts') =>
    months.reduce((total, one) => total + one[key], 0);
  return {
    months,
    bars: months.slice(-MOST_BARS).map((one, i, shown) => ({
      month: one.month,
      name: shortName(one.month),
      n: one.trainedDays,
      latest: i === shown.length - 1,
    })),
    trainedDays: sum('trainedDays'),
    span: spanOf(months[0]?.month ?? current, current),
    length: months.length === 1 ? 'IN 1 MONTH' : `IN ${months.length} MONTHS`,
    totals: { reps: sum('reps'), heldSeconds: sum('heldSeconds'), workouts: sum('workouts') },
    now: months[nowAt],
    before: months.slice(0, Math.max(0, nowAt)).find((one) => one.exercises.length > 0),
    moves: movesOf(months),
  };
}

export function held(seconds: number) {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  if (hours > 0) return `${hours}h ${minutes}m`;
  return minutes > 0 ? `${minutes}m` : `${seconds}s`;
}

export const reviewRows = (history: History) =>
  [...history.reviews]
    .sort((a, b) => b.writtenOn.localeCompare(a.writtenOn))
    .map((review) => ({ ...review, month: longName(review.writtenOn.slice(0, 7)).toUpperCase() }));
