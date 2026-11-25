import { describe, expect, it } from 'vite-plus/test';

import { longestSeconds, sessionsOf } from './amounts';
import { challengeOf, type Suggestion } from '@/coach/challenge';
import { expand, sessionOn } from '@/workout/plan/plan';

const basics = (rounds: number): Suggestion => ({
  name: 'Basics',
  days: 30,
  plan: {
    shape: 'rounds',
    rounds,
    steps: [
      { exercise: 'squat', amount: 15, growTo: null, test: false },
      { exercise: 'pushup', amount: 8, growTo: null, test: false },
    ],
  },
  rest: 60,
  why: 'One change.',
});
const ladder: Suggestion = {
  name: 'Squat ladder',
  days: 30,
  plan: {
    shape: 'ladder',
    order: 'up',
    top: 3,
    steps: [{ exercise: 'squat', first: 5, climb: 5 }],
  },
  rest: 30,
  why: 'One change.',
};
const rests = (suggestion: Suggestion) =>
  expand(sessionOn(challengeOf(suggestion), 1)).filter(({ exercise }) => exercise === 'rest')
    .length;
const measured = (suggestion: Suggestion) => longestSeconds(sessionsOf(challengeOf(suggestion)));

describe('the seconds of a day', () => {
  it('count the rests the player gives: one after every round but the last', () => {
    expect([1, 2, 3].map((rounds) => rests(basics(rounds)))).toEqual([0, 1, 2]);
    expect(measured(basics(1))).toBe(69);
    expect(measured(basics(2))).toBe(198);
    expect(measured(basics(3))).toBe(327);
  });

  it('count a rest after every rung of a ladder but the top', () => {
    expect(rests(ladder)).toBe(2);
    expect(measured(ladder)).toBe(150);
  });

  it('count a rest for at most what it is capped at, and the work in full', () => {
    expect(longestSeconds(sessionsOf(challengeOf({ ...basics(3), rest: 300 })), 90)).toBe(387);
  });
});
