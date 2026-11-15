import { useActorRef, useSelector } from '@xstate/react';
import { createContext, useContext } from 'react';
import { AppState } from 'react-native';
import { assign, fromCallback, setup } from 'xstate';

import { today, type Day } from '@/lib/day';

/** Today, as the startup machine keeps it: it turns at midnight and is read again when the app returns. */
export const Today = createContext<Day>(today());

/** Screens read today here, never with `today()` while rendering: then a page left open turns at midnight. */
export const useToday = () => useContext(Today);

/**
 * The one timer behind the app's sense of time, for an actor's callback: calls `tick` at the start
 * (`fresh`), as each minute turns (which lands on midnight too), and when the app comes back to the front
 * (`fresh` again: a timer can fire late or not at all while the phone sleeps). Returns the cleanup.
 */
export function everyMinute(tick: (now: number, fresh: boolean) => void) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const turn = (fresh: boolean) => {
    const now = Date.now();
    tick(now, fresh);
    clearTimeout(timer);
    timer = setTimeout(() => turn(false), 60_000 - (now % 60_000));
  };
  const foreground = AppState.addEventListener('change', (state) => {
    if (state === 'active') turn(true);
  });
  turn(true);
  return () => {
    clearTimeout(timer);
    foreground.remove();
  };
}

type Minute = { type: 'minute'; now: number };

const minutes = fromCallback<Minute>(({ sendBack }) =>
  everyMinute((now) => sendBack({ type: 'minute', now })),
);

const clock = setup<{ now: number }, Minute, { minutes: typeof minutes }>({
  actors: { minutes },
}).createMachine({
  context: () => ({ now: Date.now() }),
  invoke: { src: 'minutes' },
  on: { minute: { actions: assign({ now: ({ event }) => event.now }) } },
});
/**
 * The time now (epoch ms), read again as each minute turns while the component is mounted: only what
 * shows the time re-renders, not the providers around every screen.
 */
export function useNow() {
  return useSelector(useActorRef(clock), (state) => state.context.now);
}
