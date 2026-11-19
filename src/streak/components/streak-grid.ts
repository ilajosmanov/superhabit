import { addDays, dayLabel, type Day } from '@/lib/day';
import type { DayKind } from '@/streak/streak';

export function weeks(today: Day): Day[][] {
  const count = 13;
  const monday = addDays(today, -((new Date(`${today}T00:00:00Z`).getUTCDay() + 6) % 7));
  return Array.from({ length: count }, (_, week) =>
    Array.from({ length: 7 }, (_, day) => addDays(monday, (week - count + 1) * 7 + day)),
  );
}

export function dayWords(day: Day, kind: DayKind, today: Day) {
  const suffix =
    kind === 'rest'
      ? ' · REST DAY'
      : kind === 'frozen'
        ? ' · FROZEN'
        : kind === 'missed'
          ? ' · MISSED'
          : '';
  return `${day === today ? 'TODAY · ' : ''}${dayLabel(day)}${suffix}`;
}

export const GAP = 3;

export function dayAt(today: Day, x: number, y: number, width: number, height: number): Day | null {
  const columns = weeks(today);
  const column = Math.floor((x * columns.length) / (width + GAP));
  const row = Math.floor((y * 7) / (height + GAP));
  const day = columns[column]?.[row];
  return x >= 0 && y >= 0 && day !== undefined && day <= today ? day : null;
}

const NUDGES = [
  'The couch is winning today. One set and it loses.',
  'Your muscles are bored. Give them one set.',
  'Zero reps so far. Every legend starts with one.',
];

export function emptyDayWords(day: Day, kind: DayKind, today: Day): string | readonly string[] {
  if (kind === 'rest') return 'Rest day. Take it easy.';
  if (day === today) return NUDGES;
  return kind === 'frozen' ? 'No sets. A freeze kept your streak going.' : 'No sets on this day.';
}
