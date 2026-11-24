import { describe, expect, it } from 'vite-plus/test';

import { TODAY, TURNED_45, TWO_MONTHS } from '../src/coach/__fixtures__/two-months';
import { digest } from '../src/coach/digest';
import {
  exerciseDropped,
  inventedNumbers,
  mainTrainingDropped,
  recitedNumbers,
  timeUnused,
  type Case,
} from './checks';
import { SIMULATED } from './coach-cases';
import type { Suggestion } from '@/coach/challenge';
import type { Next } from '@/coach/next';
import type { Review } from '@/coach/review';

const request: Case = {
  month: digest(TWO_MONTHS, TODAY),
  profile: { goal: 'stronger', daysAWeek: 5, minutes: 20, avoid: [] },
  before: null,
};

const basics = (rounds: number, pushups: number): Suggestion => ({
  name: 'Basics',
  days: 14,
  plan: {
    shape: 'rounds',
    rounds,
    steps: [
      { exercise: 'squat', amount: 25, growTo: null, test: false },
      { exercise: 'pushup', amount: pushups, growTo: null, test: false },
    ],
  },
  rest: 60,
  why: 'More push-ups.',
});
const review: Review = {
  summary: 'You trained 21 days, as many as before.',
  shape: 'Push-ups and plank reach further. Lunges pulled back.',
  stronger: [
    { exercise: 'pushup', text: 'Your tests keep climbing.', chart: 'best' },
    { exercise: 'plank', text: 'You hold 85 seconds now.', chart: 'best' },
  ],
  same: [{ exercise: 'squat', text: 'Every set reached its goal.', chart: 'none' }],
  weaker: [{ exercise: 'lunge', text: 'Most lunge sets stopped short.', chart: 'missed' }],
  focus: 'More push-ups',
  remember: 'Lunges felt too hard.',
};
const next = { suggestions: [{ ...basics(3, 14), why: '3 rounds of 14 push-ups, 42 a day.' }] };

describe('inventedNumbers', () => {
  it('knows the training numbers and the suggestion’s own', () => {
    expect(inventedNumbers(request, review, next)).toEqual([]);
  });

  it('finds numbers that are only parts of dates, or nowhere', () => {
    expect(
      inventedNumbers(
        request,
        { ...review, summary: 'You trained 2026 days, 23 more, 11 a set.' },
        next,
      ),
    ).toEqual([
      '2026 in "You trained 2026 days, 23 more, 11 a set."',
      '23 in "You trained 2026 days, 23 more, 11 a set."',
      '11 in "You trained 2026 days, 23 more, 11 a set."',
    ]);
  });
});

describe('recitedNumbers', () => {
  it('lets every text the person reads say one number at most', () => {
    expect(recitedNumbers(review)).toEqual([]);
    expect(
      recitedNumbers({
        ...review,
        shape: 'Push-ups went from 14 to 19.',
        same: [{ ...review.same[0], text: 'You did 1,500 squats.' }],
        remember: 'Tests went from 14 to 19.',
      }),
    ).toEqual(['more than one number in "Push-ups went from 14 to 19."']);
  });
});

describe('on the simulated months', () => {
  const [irregular1, , irregular3, steady1] = SIMULATED;
  const asking = (...suggestions: Suggestion[]): Next => ({ suggestions });
  describe('exerciseDropped', () => {
    it('finds plank and sit-ups gone from the first plan, but not the lunges they left', () => {
      const { request, answer } = irregular1;
      expect(exerciseDropped(request, answer.next)).toEqual([
        'plank, trained on 14 days, is in no suggestion',
        'situp, trained on 4 days, is in no suggestion',
      ]);
    });

    it('lets push-ups go after they left the push-up challenge', () => {
      const { request, answer } = irregular3;
      expect(exerciseDropped(request, answer.next)).toEqual([]);
    });

    it('lets an avoided exercise go', () => {
      const { request, answer } = steady1;
      expect(exerciseDropped(request, answer.next)).toEqual([
        'plank, trained on 17 days, is in no suggestion',
      ]);
      expect(
        exerciseDropped(
          { ...request, profile: { ...request.profile, avoid: ['burpee', 'plank'] } },
          answer.next,
        ),
      ).toEqual([]);
    });
  });

  describe('timeUnused', () => {
    const fullBody: Suggestion = {
      ...basics(3, 8),
      plan: {
        shape: 'rounds',
        rounds: 3,
        steps: [
          { exercise: 'squat', amount: 15, growTo: null, test: false },
          { exercise: 'pushup', amount: 8, growTo: null, test: true },
        ],
      },
      rest: 60,
    };
    const lunges: Suggestion = {
      ...fullBody,
      plan: {
        shape: 'rounds',
        rounds: 3,
        steps: [{ exercise: 'lunge', amount: 8, growTo: null, test: false }],
      },
    };

    it('wants all suggestions together to fill half of their 20 minutes', () => {
      const { request } = steady1;
      expect(timeUnused(request, asking(fullBody))).toEqual([
        'the suggestions take 387 s of 1200 s',
      ]);
      expect(timeUnused(request, asking(fullBody, lunges))).toEqual([]);
    });

    it('lets a habit be short', () => {
      const { request } = steady1;
      expect(
        timeUnused(
          { ...request, profile: { ...request.profile, goal: 'habit' } },
          asking(fullBody),
        ),
      ).toEqual([]);
    });
  });
});

describe('mainTrainingDropped', () => {
  const turned45: Case = {
    month: digest(TURNED_45, TODAY),
    profile: { goal: 'stronger', daysAWeek: 3, minutes: 20, avoid: [] },
    before: null,
  };
  const oneStep = (
    name: string,
    rounds: number,
    exercise: 'lunge' | 'pushup' | 'plank',
    amount: number,
    test: boolean,
  ): Suggestion => ({
    ...basics(rounds, 12),
    name,
    plan: { shape: 'rounds', rounds, steps: [{ exercise, amount, growTo: null, test }] },
  });
  const seen = {
    suggestions: [
      oneStep('Easier lunges', 3, 'lunge', 10, false),
      oneStep('Push-up check-in', 1, 'pushup', 5, true),
      oneStep('Plank check-in', 1, 'plank', 20, true),
    ],
  };
  const tested = (pushups: number): Suggestion => ({
    ...basics(3, pushups),
    plan: {
      shape: 'rounds',
      rounds: 3,
      steps: [
        { exercise: 'squat', amount: 25, growTo: null, test: false },
        { exercise: 'pushup', amount: pushups, growTo: null, test: true },
      ],
    },
  });

  it('fails the check-ins the coach wrote after a month of Basics and two one-offs', () => {
    expect(mainTrainingDropped(turned45, seen)).toEqual([
      'no suggestion carries "Basics, more push-ups" forward',
    ]);
  });

  it('passes when one suggestion keeps its exercises, raises one and ends with a test', () => {
    expect(
      mainTrainingDropped(turned45, {
        suggestions: [...seen.suggestions.slice(0, 2), tested(13)],
      }),
    ).toEqual([]);
  });

  it('takes a small step down, as for goals they missed, but not a bigger one', () => {
    expect(mainTrainingDropped(turned45, { suggestions: [tested(10)] })).toEqual([]);
    expect(mainTrainingDropped(turned45, { suggestions: [tested(9)] })).toEqual([
      'no suggestion carries "Basics, more push-ups" forward',
    ]);
  });

  it('wants the test at the end only when the goal is to get stronger', () => {
    expect(mainTrainingDropped(turned45, { suggestions: [basics(3, 13)] })).toEqual([
      'no suggestion carries "Basics, more push-ups" forward',
    ]);
    expect(
      mainTrainingDropped(
        { ...turned45, profile: { ...turned45.profile, goal: 'endurance' } },
        { suggestions: [basics(4, 12)] },
      ),
    ).toEqual([]);
  });

  it('lets it go when they left it or it felt mostly hard', () => {
    const felt = (hard: number) => ({
      ...turned45,
      month: {
        ...turned45.month,
        challenges: turned45.month.challenges.map((challenge) =>
          challenge.name === 'Basics, more push-ups'
            ? { ...challenge, felt: { easy: 2, okay: 3, hard } }
            : challenge,
        ),
      },
    });
    expect(mainTrainingDropped(felt(6), seen)).toEqual([]);
    expect(mainTrainingDropped(felt(5), seen)).toEqual([
      'no suggestion carries "Basics, more push-ups" forward',
    ]);
  });
});
