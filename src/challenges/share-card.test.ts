import { describe, expect, it, vi } from 'vite-plus/test';

import { cardText, fittedSize } from './share-card';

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

describe('fitting longer words on the card', () => {
  it('keeps the size when the words fit', () => {
    expect(fittedSize(4, 30, 40)).toBe(4);
  });

  it('shrinks the size so the words just fit their room', () => {
    expect(fittedSize(4, 80, 40)).toBe(2);
  });
});
