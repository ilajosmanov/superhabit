import { fromCallback } from 'xstate';

import { everyMinute } from '@/components/today';
import { today, type Day } from '@/lib/day';

export type DayEvent = { type: 'day'; day: Day };

/**
 * Tells its parent what day it is (`{ type: 'day', day }`): at the start, whenever the app comes back to
 * the front, and as the minute turns on a new day: at local midnight, or within a minute of a time zone
 * change while the app is in front (React Native has no time zone event).
 */
export const dayClock = fromCallback<DayEvent>(({ sendBack }) => {
  let told: Day | undefined;
  return everyMinute((_, fresh) => {
    const day = today();
    if (fresh || day !== told) sendBack({ type: 'day', day });
    told = day;
  });
});
