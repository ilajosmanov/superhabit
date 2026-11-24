import { describe, expect, it } from 'vite-plus/test';

import { TODAY, TURNED_45, TWO_MONTHS } from '../src/coach/__fixtures__/two-months';
import { digest } from '../src/coach/digest';
import { inventedNumbers, mainTrainingDropped, moreThanOneChange, type Case } from './checks';
import type { Suggestion } from '@/coach/challenge';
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
  summary: 'You trained 21 days in the last 30, the same as before.',
  stronger: [
    { exercise: 'pushup', text: 'Your test went from 14 to 19 push-ups.', chart: 'tests' },
    { exercise: 'plank', text: 'Your test went from 60 to 85 seconds.', chart: 'tests' },
  ],
  same: [{ exercise: 'squat', text: 'You did 25 in every set, 75 a day.', chart: 'none' }],
  weaker: [{ exercise: 'lunge', text: '8 of your 12 lunge sets stopped short.', chart: 'missed' }],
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

describe('moreThanOneChange', () => {
  const suggesting = (suggestion: Suggestion) =>
    moreThanOneChange(request.month, { suggestions: [suggestion] });

  it('lets one change through', () => {
    expect(suggesting(basics(3, 14))).toEqual([]);
    expect(suggesting(basics(4, 12))).toEqual([]);
  });

  it('sees a change of rounds next to a change of amount', () => {
    expect(suggesting(basics(9, 14))).toEqual(['"Basics" the rounds and changes pushup']);
  });

  it('counts a ladder of new exercises as more than the new shape', () => {
    expect(
      suggesting({
        ...basics(3, 12),
        name: 'Ladder',
        plan: {
          shape: 'ladder',
          order: 'updown',
          top: 4,
          steps: [
            { exercise: 'squat', first: 5, climb: 5 },
            { exercise: 'burpee', first: 5, climb: 1 },
            { exercise: 'situp', first: 5, climb: 5 },
          ],
        },
      }),
    ).toEqual(['"Ladder" the shape and adds burpee and adds situp']);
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
