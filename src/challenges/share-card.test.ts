import { describe, expect, it, vi } from 'vite-plus/test';

import { cardText, fillBar } from './share-card';

// Words only: no drawing, so Skia and the cache folder stay out.
vi.mock('@shopify/react-native-skia', () => ({
  Skia: {
    XYWHRect: (x: number, y: number, width: number, height: number) => ({ x, y, width, height }),
    RRectXY: (rect: unknown) => rect,
  },
}));
vi.mock('@/storage/set-files', () => ({}));

const SET = { set: 'SET 2 OF 4', exercise: 'push-ups', hold: false, met: false, streak: 6 };

describe('the stats card in words', () => {
  it('shows reps against the goal, and the streak', () => {
    expect(cardText({ ...SET, count: 18, goal: 20 })).toEqual({
      label: 'SET 2 OF 4',
      name: 'Push-ups',
      count: '18',
      unit: '/20',
      streak: '6 DAY STREAK',
      lit: false,
    });
  });

  it('counts a hold in seconds, lit once its goal is met', () => {
    const text = cardText({
      ...SET,
      exercise: 'plank',
      count: 45,
      goal: 45,
      hold: true,
      met: true,
    });
    expect(text).toMatchObject({ name: 'Plank', count: '45', unit: '/45S', lit: true });
  });

  it('names what an open-ended set counts, and leaves out a streak not started', () => {
    expect(cardText({ ...SET, count: 31, streak: 0 })).toMatchObject({
      unit: 'REPS',
      streak: null,
    });
    expect(cardText({ ...SET, count: 50, hold: true })).toMatchObject({ unit: 'SEC' });
  });
});

describe("the live card's progress", () => {
  // Five segments 16 px wide, 5 px apart.
  const bar = { x: 0, y: 0, width: 100, height: 4, segments: 5, gap: 5, paint: 'amber' };
  const lit = (part: number, on = bar) => {
    const canvas = { drawRRect: vi.fn() };
    fillBar(canvas, on, part);
    return canvas.drawRRect.mock.calls.map(([rect]) => [rect.x, rect.width]);
  };

  it('lights a segment per rep, the next one in part while it glides', () => {
    expect(lit(0)).toEqual([]);
    expect(lit(2 / 5)).toEqual([
      [0, 16],
      [21, 16],
    ]);
    expect(lit(2.5 / 5)).toEqual([
      [0, 16],
      [21, 16],
      [42, 8],
    ]);
    expect(lit(2)).toHaveLength(5);
  });

  it('fills one bar for a hold', () => {
    expect(lit(0.25, { ...bar, segments: 0 })).toEqual([[0, 25]]);
  });
});
