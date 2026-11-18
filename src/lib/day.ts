/** Local YYYY-MM-DD; UTC arithmetic keeps calendar days independent of DST. */
export type Day = string;

/** Nonnegative epoch milliseconds that JavaScript can convert to a date. */
export const isTimestamp = (value: number) =>
  Number.isSafeInteger(value) && value >= 0 && value <= 8_640_000_000_000_000;

const DAY_MS = 86_400_000;
const dayNumber = (day: Day) =>
  Date.UTC(Number(day.slice(0, 4)), Number(day.slice(5, 7)) - 1, Number(day.slice(8, 10))) / DAY_MS;
const dayAt = (n: number): Day => new Date(n * DAY_MS).toISOString().slice(0, 10);

/** Two digits: 7 → "07". */
const pad = (n: number) => String(n).padStart(2, '0');
/** "07:42": the time `at` where you were then (`tzOffsetMin`, as saved), whatever the phone's zone is now. */
export function clockAt(at: number, tzOffsetMin: number) {
  const local = new Date(at + tzOffsetMin * 60_000);
  return `${pad(local.getUTCHours())}:${pad(local.getUTCMinutes())}`;
}
/** The phone's calendar day, not UTC's: a 00:30 workout counts for the day it is where you are. */
export const today = (now = new Date()): Day =>
  `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;

export const addDays = (day: Day, n: number) => dayAt(dayNumber(day) + n);
/** Calendar days from `from` to `to`: 1 for the next day, negative for one before. */
export const daysBetween = (from: Day, to: Day) => dayNumber(to) - dayNumber(from);

const WEEKDAYS = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
/** A calendar cell's parts: the day of the month and its month, "NOV". */
export function dateParts(day: Day) {
  const date = new Date(dayNumber(day) * DAY_MS);
  return {
    weekday: WEEKDAYS[date.getUTCDay()],
    date: date.getUTCDate(),
    month: MONTHS[date.getUTCMonth()],
  };
}

/** "SAT 7 NOV", for mono labels. */
export function dayLabel(day: Day) {
  const { weekday, date, month } = dateParts(day);
  return `${weekday} ${date} ${month}`;
}

/** The next local midnight after `now`, when today turns into tomorrow (a DST night included). */
export const nextMidnight = (now = new Date()) =>
  new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);

/** Whole minutes from `now` until the next local midnight, rounded up: 23:59:30 is 1. */
export const minutesToMidnight = (now: Date) =>
  Math.ceil((nextMidnight(now).getTime() - now.getTime()) / 60_000);
