import { fromCallback } from 'xstate';

import { everyMinute } from '@/components/today';
import { today, type Day } from '@/lib/day';

export type DayEvent = { type: 'day'; day: Day };

export const dayClock = fromCallback<DayEvent>(({ sendBack }) => {
  let told: Day | undefined;
  return everyMinute((_, fresh) => {
    const day = today();
    if (fresh || day !== told) sendBack({ type: 'day', day });
    told = day;
  });
});
