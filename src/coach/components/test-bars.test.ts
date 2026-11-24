import { describe, expect, it } from 'vite-plus/test';

import { testBars } from './test-bars';
import { FULL } from '@/coach/__fixtures__/reports';

const [pushups] = FULL.month.exercises;

describe('testBars', () => {
  it('draws the latest 8 test days, oldest first, and says only those', () => {
    const tests = [
      { day: '2026-10-26', amount: 10 },
      { day: '2026-10-29', amount: 11 },
      { day: '2026-11-01', amount: 12 },
      { day: '2026-11-04', amount: 12 },
      { day: '2026-11-07', amount: 13 },
      { day: '2026-11-10', amount: 14 },
      { day: '2026-11-13', amount: 15 },
      { day: '2026-11-16', amount: 16 },
      { day: '2026-11-19', amount: 18 },
    ];
    const bars = testBars({ ...pushups, tests });
    expect(bars.tests.map(({ day }) => day)).toEqual([
      '2026-10-29',
      '2026-11-01',
      '2026-11-04',
      '2026-11-07',
      '2026-11-10',
      '2026-11-13',
      '2026-11-16',
      '2026-11-19',
    ]);
    expect(bars.label).toBe(
      'push-ups tests, oldest first: 11 reps on 29 OCT, 12 reps on 1 NOV, 12 reps on 4 NOV, 13 reps on 7 NOV, 14 reps on 10 NOV, 15 reps on 13 NOV, 16 reps on 16 NOV, 18 reps on 19 NOV',
    );
  });
});
