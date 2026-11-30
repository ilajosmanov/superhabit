import { capitalise } from './text';

export type Day = string;
export const PHONE_DATE = 'x-phone-date';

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

export const utcDay = (now = new Date()): Day => now.toISOString().slice(0, 10);

export const addDays = (day: Day, n: number) => dayAt(dayNumber(day) + n);
export const daysBetween = (from: Day, to: Day) => dayNumber(to) - dayNumber(from);
export const mondayOf = (day: Day) =>
  addDays(day, -((new Date(dayNumber(day) * DAY_MS).getUTCDay() + 6) % 7));

const WEEKDAYS = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
export const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];
const MONTHS = MONTH_NAMES.map((name) => name.slice(0, 3).toUpperCase());
export function dateParts(day: Day) {
  const date = new Date(dayNumber(day) * DAY_MS);
  return {
    weekday: WEEKDAYS[date.getUTCDay()],
    date: date.getUTCDate(),
    month: MONTHS[date.getUTCMonth()],
  };
}

export function shortDate(day: Day) {
  const { weekday, date, month } = dateParts(day);
  return `${capitalise(weekday.toLowerCase())} ${date} ${capitalise(month.toLowerCase())}`;
}

export function dayLabel(day: Day) {
  const { weekday, date, month } = dateParts(day);
  return `${weekday} ${date} ${month}`;
}

export const nextMidnight = (now = new Date()) =>
  new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);

export const minutesToMidnight = (now: Date) =>
  Math.ceil((nextMidnight(now).getTime() - now.getTime()) / 60_000);

export const GRID_WEEKS = 13;
