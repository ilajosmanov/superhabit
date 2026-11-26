import { useActorRef, useSelector } from '@xstate/react';
import { createContext, useContext } from 'react';
import { AppState } from 'react-native';
import { assign, fromCallback, setup } from 'xstate';

import { today, type Day } from '@/lib/day';

export const Today = createContext<Day>(today());

export const useToday = () => useContext(Today);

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
export function useNow() {
  return useSelector(useActorRef(clock), (state) => state.context.now);
}

// shortcut: dark from 20:00 to 05:00 by the clock, not by sunset; use the sun's times if it reads wrong.
export const useNight = () => {
  const hour = new Date(useNow()).getHours();
  return hour >= 20 || hour < 5;
};
