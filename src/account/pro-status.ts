import type { Pro } from './store';
import { daysBetween, today as dayOf, type Day } from '@/lib/day';

const dateWords = (iso: string) =>
  new Date(iso).toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' });

const PLAN_NAME = { yearly: 'Yearly', monthly: 'Monthly' } as const;

export const PRO_PITCH =
  'Sync challenges, workouts and videos across phones, every challenge you build, and streak freezes. Yearly or monthly.';

export function proStatus(
  { plan, trial, until, renews }: Pro,
  today: Day,
  store: string,
): { value: string; note?: string } {
  const name = plan ? PLAN_NAME[plan] : null;
  if (!until) return { value: name ?? 'On Pro' };
  const date = dateWords(until);
  if (trial) {
    const left = Math.max(0, daysBetween(today, dayOf(new Date(until))));
    const when = left === 0 ? 'today' : `on ${date}`;
    return {
      value:
        left === 0 ? 'Trial ends today' : `Trial · ${left} ${left === 1 ? 'day' : 'days'} left`,
      note: renews
        ? `${name ? `${name} starts` : 'Pro renews'} ${when} unless you cancel in ${store}.`
        : `Your free trial ends ${when}, and Pro with it.`,
    };
  }
  return {
    value: name ?? 'On Pro',
    note: renews
      ? `Renews on ${date}. Cancel any time in ${store}; Pro stays until then.`
      : `Ends on ${date} and won't renew.`,
  };
}
