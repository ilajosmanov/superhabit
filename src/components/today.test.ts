import { afterEach, expect, it, vi } from 'vite-plus/test';

import { everyMinute } from './today';

vi.mock('react-native', () => ({
  AppState: { addEventListener: () => ({ remove: () => {} }) },
}));

afterEach(() => vi.useRealTimers());

it('ticks as each minute turns on the clock, not a minute after it started', () => {
  vi.useFakeTimers({ now: new Date(2026, 10, 9, 23, 57, 40) });
  const ticks: string[] = [];
  const stop = everyMinute((now, fresh) =>
    ticks.push(`${new Date(now).toTimeString().slice(0, 8)}${fresh ? ' fresh' : ''}`),
  );
  vi.advanceTimersByTime(19_999);
  expect(ticks).toEqual(['23:57:40 fresh']);
  vi.advanceTimersByTime(1 + 2 * 60_000);
  expect(ticks).toEqual(['23:57:40 fresh', '23:58:00', '23:59:00', '00:00:00']);
  stop();
  expect(vi.getTimerCount()).toBe(0);
});
