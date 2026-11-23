import { t } from 'i18next';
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
  const named = day === today ? t('streak:day.today', { day: dayLabel(day) }) : dayLabel(day);
  return kind === 'rest' || kind === 'frozen' || kind === 'missed'
    ? t(`streak:day.${kind}`, { day: named })
    : named;
}

export const GAP = 3;

export function dayAt(today: Day, x: number, y: number, width: number, height: number): Day | null {
  const columns = weeks(today);
  const column = Math.floor((x * columns.length) / (width + GAP));
  const row = Math.floor((y * 7) / (height + GAP));
  const day = columns[column]?.[row];
  return x >= 0 && y >= 0 && day !== undefined && day <= today ? day : null;
}

const nudges = () => [t('streak:nudge.0'), t('streak:nudge.1'), t('streak:nudge.2')];

export function emptyDayWords(day: Day, kind: DayKind, today: Day): string | readonly string[] {
  if (kind === 'rest') return t('streak:empty.rest');
  if (day === today) return nudges();
  return kind === 'frozen' ? t('streak:empty.frozen') : t('streak:empty.none');
}
