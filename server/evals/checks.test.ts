import { describe, expect, it } from 'vite-plus/test';

import { crossed } from '../src/coach/__fixtures__/crossed';
import { TODAY, TURNED_45, TWO_MONTHS } from '../src/coach/__fixtures__/two-months';
import { digest } from '../src/coach/digest';
import { recited } from '../src/coach/texts';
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

  it('finds numbers that are only parts of dates in the data, or nowhere, and lets a date or a year be', () => {
    const summary = 'On November 23 of 2026 you trained 24 days, 13 more.';
    expect(inventedNumbers(request, { ...review, summary }, next)).toEqual([
      `24 in "${summary}"`,
      `13 in "${summary}"`,
    ]);
  });

  it('knows the limits, main training and minutes the plan was told', () => {
    const summary = 'Push-ups may reach 43 a day.';
    expect(inventedNumbers(request, { ...review, summary }, next)).toEqual([]);
  });
});

describe('recitedNumbers', () => {
  it('counts a time on the clock or a date with a slash as one number, as the coach does', () => {
    const one = { ...review, summary: 'Your longest plank was 1:20.', shape: 'Back on 11/23.' };
    expect(recitedNumbers(one)).toEqual([]);
    expect(recited(one)).toEqual([]);
    const two = { ...review, summary: 'Your plank went from 1:20 to 1:45.' };
    expect(recitedNumbers(two)).toEqual([
      'more than one number in "Your plank went from 1:20 to 1:45."',
    ]);
    expect(recited(two)).toHaveLength(1);
  });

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

  it('flags the same texts the coach asks again for', () => {
    const recites = {
      ...review,
      summary: 'Since November 3 you trained on 17 days, up from 13.',
      shape: 'Push-ups went from 14 to 19.',
      same: [{ ...review.same[0], text: 'You did 1,500 squats in 2026.' }],
    };
    const quoted = (problem: string) => problem.match(/"(.*?)"/)?.[1];
    expect(recited(recites).map(quoted)).toEqual(recitedNumbers(recites).map(quoted));
    expect(recited(recites)).toHaveLength(2);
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

    it('asks push-ups back after they left the push-up challenge as boring, as the coach does', () => {
      const { request, answer } = irregular3;
      expect(exerciseDropped(request, answer.next)).toEqual([
        'pushup, trained on 5 days, is in no suggestion',
      ]);
    });

    it('lets lunges go after they left a challenge that only tested them', () => {
      const { weaker: _weaker, ...request } = crossed(
        'three days of lunge tests, then left because they hurt',
      );
      const squats: Suggestion = {
        name: 'Squats',
        days: 30,
        plan: {
          shape: 'rounds',
          rounds: 3,
          steps: [{ exercise: 'squat', amount: 20, growTo: null, test: false }],
        },
        rest: 60,
        why: 'Squats hold.',
      };
      expect(exerciseDropped(request, { suggestions: [squats] })).toEqual([]);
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
        steps: [{ exercise: 'lunge', amount: 17, growTo: null, test: false }],
      },
    };

    it('wants all suggestions together to fill half of their 20 minutes, with a rest after every round but the last', () => {
      const { request } = steady1;
      expect(timeUnused(request, asking(fullBody))).toEqual([
        'the suggestions take 327 s, under the least of 600 s, each rest counted up to 90 s',
      ]);
      expect(timeUnused(request, asking(fullBody, lunges))).toEqual([]);
    });

    it('counts a rest for 90 seconds at most, so five-minute rests do not fill the day', () => {
      const { request } = steady1;
      expect(timeUnused(request, asking({ ...fullBody, rest: 300 }))).toEqual([
        'the suggestions take 387 s, under the least of 600 s, each rest counted up to 90 s',
      ]);
    });

    it('asks a plan only to fill half of what push-ups can when they are all they may do', () => {
      const { weaker: _weaker, ...pushups } = crossed('push-ups only, ten minutes');
      const tens = (rounds: number): Suggestion => ({
        ...fullBody,
        plan: {
          shape: 'rounds',
          rounds,
          steps: [{ exercise: 'pushup', amount: 10, growTo: null, test: false }],
        },
      });
      expect(timeUnused(pushups, asking(tens(3)))).toEqual([]);
      expect(timeUnused(pushups, asking(tens(1)))).toEqual([
        'the suggestions take 30 s, under the least of 144 s, each rest counted up to 90 s',
      ]);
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
    exercise: 'lunge' | 'pushup' | 'plank' | 'squat',
    amount: number,
    test: boolean,
  ): Suggestion => ({
    ...basics(rounds, 12),
    name,
    plan: { shape: 'rounds', rounds, steps: [{ exercise, amount, growTo: null, test }] },
  });
  const squats = (rounds: number, amount: number) =>
    oneStep('Squats', rounds, 'squat', amount, false);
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

  it('holds the rounds the coach was told, a ladder’s rungs counted, though fewer bigger sets ask as much', () => {
    const { weaker: _weaker, ...ladder } = crossed(
      'a ladder of 5, 10, 15 and 20 push-ups, as a habit',
    );
    const pushups = (rounds: number, amount: number): Suggestion =>
      oneStep('Push-ups', rounds, 'pushup', amount, false);
    expect(mainTrainingDropped(ladder, { suggestions: [pushups(4, 16)] })).toEqual([]);
    expect(mainTrainingDropped(ladder, { suggestions: [pushups(3, 20)] })).toEqual([
      'no suggestion carries "ladder" forward',
    ]);
    const climbing: Suggestion = {
      ...pushups(1, 5),
      plan: {
        shape: 'ladder',
        order: 'up',
        top: 4,
        steps: [{ exercise: 'pushup', first: 8, climb: 4 }],
      },
    };
    expect(mainTrainingDropped(ladder, { suggestions: [climbing] })).toEqual([]);
  });

  it('asks for no exercise left because it hurt, and no amount the coach let go to fit their minutes', () => {
    const { weaker: _hurt, ...hurt } = crossed(
      'main training with push-ups, and push-ups left because they hurt',
    );
    expect(
      mainTrainingDropped(hurt, { suggestions: [oneStep('Squats', 3, 'lunge', 10, false)] }),
    ).toEqual(['no suggestion carries "basics" forward']);
    expect(mainTrainingDropped(hurt, { suggestions: [squats(3, 20)] })).toEqual([]);
    const { weaker: _short, ...short } = crossed(
      'three challenges of ten minutes on the same days, now ten minutes',
    );
    expect(mainTrainingDropped(short, { suggestions: [squats(4, 15)] })).toEqual([]);
  });

  it('asks for push-ups in it after a finisher with them was left as too easy', () => {
    const { weaker: _weaker, ...finisher } = crossed(
      'squats and push-ups on 11 days, and a push-up finisher left as too easy',
    );
    expect(mainTrainingDropped(finisher, { suggestions: [squats(3, 20)] })).toEqual([
      'no suggestion carries "basics" forward',
    ]);
    expect(exerciseDropped(finisher, { suggestions: [squats(3, 20)] })).toEqual([
      'pushup, trained on 14 days, is in no suggestion',
    ]);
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
