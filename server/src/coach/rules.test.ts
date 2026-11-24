import { describe, expect, it } from 'vite-plus/test';

import { TODAY, TURNED_45, TWO_MONTHS } from './__fixtures__/two-months';
import { digest } from './digest';
import type { NextRequest } from './prompt';
import { nextProblems, reviewProblems } from './rules';
import type { LeaveReason } from '@/challenges/leave-reason';
import type { Suggestion } from '@/coach/challenge';
import type { Review } from '@/coach/review';
import type { ExerciseId } from '@/exercises/registry';

const request: Pick<NextRequest, 'month' | 'profile'> = {
  month: digest(TWO_MONTHS, TODAY),
  profile: { goal: 'stronger', daysAWeek: 5, minutes: 20, avoid: [] },
};

const line = (exercise: ExerciseId, text: string): Review['same'][number] => ({
  exercise,
  text,
  chart: 'none',
});
const rounds = (
  name: string,
  count: number,
  steps: { exercise: ExerciseId; amount: number; growTo?: number }[],
  rest = 60,
): Suggestion => ({
  name,
  days: 14,
  plan: {
    shape: 'rounds',
    rounds: count,
    steps: steps.map(({ exercise, amount, growTo }) => ({
      exercise,
      amount,
      growTo: growTo ?? null,
      test: false,
    })),
  },
  rest,
  why: 'One change.',
});
const review: Review = {
  summary: 'You trained 21 days, all on weekdays.',
  stronger: [
    line('pushup', 'Your test went from 14 to 19 push-ups.'),
    line('plank', 'Your test went from 60 to 85 seconds.'),
  ],
  same: [line('squat', 'You did 25 in every set.')],
  weaker: [line('lunge', '8 of your 12 lunge sets stopped short.')],
  focus: 'Lighter lunges',
  remember: 'Lunges felt too hard. Push-ups and plank keep going up.',
};
const lighter = rounds('Lunges, lighter', 3, [{ exercise: 'lunge', amount: 10 }]);
const suggesting = (...suggestions: Suggestion[]) => nextProblems(request, { suggestions });

describe('reviewProblems', () => {
  it('refuses gym and data words in any form, in every text the person reads', () => {
    expect(reviewProblems(review)).toEqual([]);
    expect(
      reviewProblems({
        ...review,
        summary: 'Your volumes plateaued, so the metrics show 10% more intensities and loads.',
        same: [line('squat', 'A percentage of your tempos.')],
        focus: 'Capacity',
        remember: 'Plateaus bother them.',
      }),
    ).toEqual([
      'says "volumes"',
      'says "plateaued"',
      'says "metrics"',
      'says "%"',
      'says "intensities"',
      'says "loads"',
      'says "percentage"',
      'says "tempos"',
      'says "Capacity"',
      'says "Plateaus"',
    ]);
  });
});

describe('nextProblems', () => {
  it('passes suggestions that lower what was too hard', () => {
    expect(suggesting(lighter)).toEqual([]);
  });

  it('refuses gym and data words in the suggestions too', () => {
    expect(suggesting({ ...lighter, name: 'Volume week', why: 'Less load.' })).toEqual([
      'says "Volume"',
      'says "load"',
    ]);
  });

  it('refuses a day that grows by more than a fifth, as tripling the rounds does', () => {
    expect(
      suggesting(
        rounds('Basics, more rounds', 9, [
          { exercise: 'squat', amount: 25 },
          { exercise: 'pushup', amount: 12 },
        ]),
      ),
    ).toEqual([
      '"Basics, more rounds" asks 225 squat in a day, more than a fifth above the 75 of "Basics, more push-ups", where they trained it most',
      '"Basics, more rounds" asks 108 pushup in a day, more than a fifth above the 36 of "Basics, more push-ups", where they trained it most',
    ]);
  });

  it('refuses a set that grows by more than a fifth on any day, and lets one with no history be', () => {
    expect(
      suggesting(
        rounds('Longer plank', 1, [{ exercise: 'plank', amount: 50, growTo: 60 }]),
        rounds('Bridges', 3, [{ exercise: 'glute-bridge', amount: 50 }]),
      ),
    ).toEqual([
      '"Longer plank" asks 60 plank in one set, more than a fifth above the 45 of "Basics, more push-ups", where they trained it most',
    ]);
  });

  it('refuses lunges they left as too hard at 12, suggested at 11 growing to 20', () => {
    expect(
      suggesting({
        ...rounds('Lunges again', 3, [{ exercise: 'lunge', amount: 11, growTo: 20 }]),
        days: 30,
      }),
    ).toEqual([
      '"Lunges again" asks 20 lunge in one set, more than a fifth above the 12 of "Leg week", where they trained it most',
      '"Lunges again" asks 20 lunge in one set again, they left "Leg week" as too hard at 12',
      '"Lunges again" asks 20 lunge in one set, above the 12 of "Leg week", which felt mostly hard',
    ]);
  });

  it('refuses raising what felt mostly hard, even by a small step', () => {
    const bored = {
      ...request,
      month: {
        ...request.month,
        challenges: request.month.challenges.map((challenge) => ({
          ...challenge,
          leftBecause: null,
        })),
      },
    };
    expect(
      nextProblems(bored, {
        suggestions: [rounds('Lunges, one more', 3, [{ exercise: 'lunge', amount: 13 }])],
      }),
    ).toEqual([
      '"Lunges, one more" asks 13 lunge in one set, above the 12 of "Leg week", which felt mostly hard',
    ]);
  });

  it('refuses a workout far longer than their minutes', () => {
    expect(
      nextProblems(
        { ...request, profile: { ...request.profile, minutes: 10 } },
        {
          suggestions: [
            rounds(
              'Basics, long rests',
              3,
              [
                { exercise: 'squat', amount: 25 },
                { exercise: 'pushup', amount: 12 },
              ],
              300,
            ),
          ],
        },
      ),
    ).toEqual(['"Basics, long rests" takes about 21 minutes, not 10']);
  });
});

describe('nextProblems after a month of Basics and two small one-offs the day before', () => {
  const turned45: Pick<NextRequest, 'month' | 'profile'> = {
    month: digest(TURNED_45, TODAY),
    profile: { goal: 'stronger', daysAWeek: 3, minutes: 20, avoid: [] },
  };
  const checkIn = (name: string, exercise: ExerciseId, amount: number): Suggestion => ({
    ...rounds(name, 1, []),
    plan: { shape: 'rounds', rounds: 1, steps: [{ exercise, amount, growTo: null, test: true }] },
  });

  it('measures each exercise from the challenge they trained it in most, not from a one-off', () => {
    expect(
      nextProblems(turned45, {
        suggestions: [
          rounds('Basics, one more push-up', 3, [
            { exercise: 'squat', amount: 25 },
            { exercise: 'pushup', amount: 13 },
          ]),
        ],
      }),
    ).toEqual([]);
  });

  it('refuses check-ins far below what they do comfortably, with no reason in their month', () => {
    expect(
      nextProblems(turned45, {
        suggestions: [
          rounds('Easier lunges', 3, [{ exercise: 'lunge', amount: 10 }]),
          checkIn('Push-up check-in', 'pushup', 5),
          checkIn('Plank check-in', 'plank', 20),
        ],
      }),
    ).toEqual([
      '"Push-up check-in" asks 5 pushup in one set and 5 in a day, below half the 12 and 36 of "Basics, more push-ups", where they trained it most, and nothing in their month calls for going that low',
      '"Plank check-in" asks 20 plank in one set and 20 in a day, below half the 45 and 45 of "Basics, more push-ups", where they trained it most, and nothing in their month calls for going that low',
    ]);
  });

  it('lets an exercise go far below when their month gives a reason', () => {
    expect(
      nextProblems(turned45, {
        suggestions: [rounds('Lunges, half', 3, [{ exercise: 'lunge', amount: 5 }])],
      }),
    ).toEqual([]);
    const noTime: LeaveReason = 'no_time';
    const leftForTime = {
      ...turned45,
      month: {
        ...turned45.month,
        challenges: turned45.month.challenges.map((challenge) => ({
          ...challenge,
          leftBecause: challenge.leftBecause && noTime,
        })),
      },
    };
    expect(
      nextProblems(leftForTime, { suggestions: [checkIn('Push-up check-in', 'pushup', 5)] }),
    ).toEqual([]);
    const longRests: Pick<NextRequest, 'month' | 'profile'> = {
      month: {
        ...turned45.month,
        challenges: turned45.month.challenges.map((challenge) =>
          challenge.name === 'Basics, more push-ups'
            ? {
                ...challenge,
                plan: [
                  {
                    steps: [
                      { exercise: 'squat', goal: { type: 'reps', n: 25 } },
                      { exercise: 'pushup', goal: { type: 'reps', n: 12 } },
                      { exercise: 'rest', goal: { type: 'seconds', n: 300 } },
                    ],
                    rounds: 3,
                  },
                ],
              }
            : challenge,
        ),
      },
      profile: { ...turned45.profile, minutes: 10 },
    };
    expect(
      nextProblems(longRests, { suggestions: [checkIn('Push-up check-in', 'pushup', 5)] }),
    ).toEqual([]);
  });
});
