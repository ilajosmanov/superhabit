export type Day = string;

export const isTimestamp = (value: number) =>
  Number.isSafeInteger(value) && value >= 0 && value <= 8_640_000_000_000_000;

const DAY_MS = 86_400_000;
const dayNumber = (day: Day) =>
  Date.UTC(Number(day.slice(0, 4)), Number(day.slice(5, 7)) - 1, Number(day.slice(8, 10))) / DAY_MS;
const dayAt = (n: number): Day => new Date(n * DAY_MS).toISOString().slice(0, 10);

const pad = (n: number) => String(n).padStart(2, '0');
export function clockAt(at: number, tzOffsetMin: number) {
  const local = new Date(at + tzOffsetMin * 60_000);
  return `${pad(local.getUTCHours())}:${pad(local.getUTCMinutes())}`;
}
export const today = (now = new Date()): Day =>
  `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;

export const addDays = (day: Day, n: number) => dayAt(dayNumber(day) + n);
export const daysBetween = (from: Day, to: Day) => dayNumber(to) - dayNumber(from);

export type DayNames = {
  weekdays: readonly string[];
  months: readonly string[];
  label: (parts: { weekday: string; date: number; month: string }) => string;
  locale?: string;
};

const ENGLISH: DayNames = {
  weekdays: ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'],
  months: ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'],
  label: ({ weekday, date, month }) => `${weekday} ${date} ${month}`,
};
let names = ENGLISH;

export function nameDays(next: DayNames | null) {
  names = next ?? ENGLISH;
}

export const dateLocale = () => names.locale;

export function dateParts(day: Day) {
  const date = new Date(dayNumber(day) * DAY_MS);
  return {
    weekday: names.weekdays[date.getUTCDay()],
    date: date.getUTCDate(),
    month: names.months[date.getUTCMonth()],
  };
}

export const dayLabel = (day: Day) => names.label(dateParts(day));

export const nextMidnight = (now = new Date()) =>
  new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);

export const minutesToMidnight = (now: Date) =>
  Math.ceil((nextMidnight(now).getTime() - now.getTime()) / 60_000);
