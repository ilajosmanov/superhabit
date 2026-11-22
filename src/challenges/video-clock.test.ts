import { expect, it } from 'vite-plus/test';

import { tick, type Report } from './video-clock';

const report = (n: number, time: number, more: Partial<Report> = {}): Report => ({
  take: 'a',
  time,
  playing: true,
  glide: true,
  n,
  ...more,
});

it('runs on between reports while playing, and stands still while paused', () => {
  const first = tick(null, report(1, 2), 0.016);
  expect(first).toEqual({ take: 'a', time: 2, n: 1 });
  expect(tick(first, report(1, 2), 0.05)?.time).toBeCloseTo(2.05);
  expect(tick(first, report(1, 2, { playing: false }), 0.05)?.time).toBe(2);
});

it('pulls halfway towards a report that came a little late, rather than jumping back', () => {
  const shown = { take: 'a', time: 2.1, n: 1 };
  expect(tick(shown, report(2, 2.06), 0)?.time).toBeCloseTo(2.08);
});

it('jumps straight to a seek or a pause, however small, to a far report, and to a new take', () => {
  const shown = { take: 'a', time: 2.1, n: 1 };
  expect(tick(shown, report(2, 2.06, { glide: false }), 0)?.time).toBe(2.06);
  expect(tick(shown, report(2, 2.06, { playing: false }), 0)?.time).toBe(2.06);
  expect(tick(shown, report(2, 5), 0)?.time).toBe(5);
  expect(tick(shown, report(1, 0.1, { take: 'b' }), 0)).toEqual({ take: 'b', time: 0.1, n: 1 });
});

it('forgets the time once the reel stops reporting one', () => {
  expect(tick({ take: 'a', time: 2.1, n: 1 }, null, 0.016)).toBeNull();
});

it('runs no further than a moment past the last report, when the reports stop or a frame comes late', () => {
  const shown = { take: 'a', time: 2.2, n: 1 };
  expect(tick(shown, report(1, 2), 5)?.time).toBeCloseTo(2.3);
});

it('keeps the very same pose while paused, so nothing is drawn again', () => {
  const shown = { take: 'a', time: 2, n: 1 };
  expect(tick(shown, report(1, 2, { playing: false }), 0.016)).toBe(shown);
  expect(tick(shown, report(2, 2, { playing: false }), 0.1)).toBe(shown);
});
