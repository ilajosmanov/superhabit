import { describe, expect, it } from 'vite-plus/test';

import type { Suggestion } from './challenge';
import { planLines } from './plan-lines';

const base = { name: 'Next', days: 30, why: 'Because.' } as const;

describe('planLines', () => {
  it('says what one day of rounds asks for, with growth and the test day', () => {
    const suggestion: Suggestion = {
      ...base,
      rest: 60,
      plan: {
        shape: 'rounds',
        rounds: 3,
        steps: [
          { exercise: 'squat', amount: 25, growTo: 35, test: false },
          { exercise: 'pushup', amount: 12, growTo: null, test: true },
          { exercise: 'plank', amount: 45, growTo: null, test: false },
        ],
      },
    };
    expect(planLines(suggestion)).toEqual({
      label: '3 ROUNDS · 60S REST',
      rows: [
        {
          exercise: 'squat',
          name: 'Squats',
          amount: '25 → 35 REPS',
          note: 'GROWS EACH DAY',
        },
        {
          exercise: 'pushup',
          name: 'Push-ups',
          amount: '12 REPS',
          note: 'LAST DAY: MAX',
        },
        { exercise: 'plank', name: 'Plank', amount: '45 SEC', note: null },
      ],
    });
  });

  it('leaves the rest out of a single round, which has nothing to rest before', () => {
    const suggestion: Suggestion = {
      ...base,
      rest: 60,
      plan: {
        shape: 'rounds',
        rounds: 1,
        steps: [{ exercise: 'squat', amount: 40, growTo: null, test: false }],
      },
    };
    expect(planLines(suggestion).label).toBe('1 ROUND');
  });

  it('sums a ladder up as its first and top rung, in the order it is climbed', () => {
    const ladder = (order: 'up' | 'updown' | 'down'): Suggestion => ({
      ...base,
      rest: 30,
      plan: {
        shape: 'ladder',
        order,
        top: 4,
        steps: [{ exercise: 'plank', first: 30, climb: 10 }],
      },
    });
    expect(planLines(ladder('updown'))).toEqual({
      label: 'LADDER UP AND BACK · 7 RUNGS · 30S REST',
      rows: [
        { exercise: 'plank', name: 'Plank', amount: '30 → 60 SEC', note: '10 MORE EACH RUNG' },
      ],
    });
    expect(planLines(ladder('down'))).toEqual({
      label: 'LADDER DOWN · 4 RUNGS · 30S REST',
      rows: [
        { exercise: 'plank', name: 'Plank', amount: '60 → 30 SEC', note: '10 LESS EACH RUNG' },
      ],
    });
  });
});
