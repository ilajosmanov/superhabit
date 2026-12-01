import * as Sentry from '@sentry/cloudflare';

import { addDays, type Day } from '@/lib/day';

const minutesAhead = (zone: string, at: number) => {
  const name = new Intl.DateTimeFormat('en-US', { timeZone: zone, timeZoneName: 'longOffset' })
    .formatToParts(at)
    .find((part) => part.type === 'timeZoneName')?.value;
  const [, sign = '+', hours = '0', minutes = '0'] =
    /^GMT([+-])(\d\d):(\d\d)$/.exec(name ?? '') ?? [];
  return (sign === '-' ? -1 : 1) * (Number(hours) * 60 + Number(minutes));
};

export function proofUntil(day: Day, zone: string, tzOffsetMin: number) {
  const noon = Date.parse(`${addDays(day, 1)}T12:00:00Z`);
  try {
    return noon - minutesAhead(zone, noon - tzOffsetMin * 60_000) * 60_000;
  } catch {
    Sentry.captureMessage('a workout came with a time zone the server cannot read', {
      level: 'warning',
      extra: { zone },
    });
    return noon - tzOffsetMin * 60_000;
  }
}
