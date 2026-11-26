import { describe, expect, it } from 'vite-plus/test';

import {
  lighter,
  logged,
  ofMonth,
  request,
  rounds,
  suggesting,
  trainedFor,
  type Planned,
} from './__fixtures__/plans';
import { ran } from './__fixtures__/ran';
import { tooMuch } from './rules';

describe('tooMuch', () => {
  it('passes suggestions that lower what was too hard', () => {
    expect(suggesting(lighter)).toEqual([]);
  });

  it('refuses gym and data words in the suggestions too', () => {
    expect(suggesting({ ...lighter, name: 'Volume week', why: 'Less load.' })).toEqual([
      'says "Volume"',
      'says "load"',
    ]);
  });

  it('refuses a challenge shorter than the month', () => {
    expect(suggesting({ ...lighter, days: 14 })).toEqual([
      '"Lunges, lighter" lasts 14 days, every challenge lasts 30',
    ]);
  });

  it('refuses a day that grows by more than a fifth, as more rounds do, without a test to go by', () => {
    expect(
      suggesting(
        rounds('Basics, more rounds', 5, [
          { exercise: 'squat', amount: 25 },
          { exercise: 'pushup', amount: 12 },
        ]),
      ),
    ).toEqual([
      '"Basics, more rounds" asks 125 squat in a day, more than 90, a fifth above the 75 asked of them in a day',
      '"Basics, more rounds" asks 60 pushup in a day, more than 43, a fifth above the 36 asked of them in a day',
    ]);
  });

  it('counts an exercise in two challenges as one day: both are done on the same days', () => {
    const basics = rounds('Basics again', 3, [
      { exercise: 'squat', amount: 25 },
      { exercise: 'pushup', amount: 12 },
    ]);
    expect(suggesting(basics)).toEqual([]);
    expect(suggesting(basics, rounds('Squats', 3, [{ exercise: 'squat', amount: 25 }]))).toEqual([
      '"Basics again" and "Squats" ask 150 squat in a day together, more than 90, a fifth above the 75 asked of them in a day',
    ]);
  });

  it('lets a plank tested at 85 this month grow to two thirds of it, past a fifth above the 45 they did', () => {
    const plank = (amount: number, growTo: number, count = 1) =>
      rounds('Longer plank', count, [{ exercise: 'plank', amount, growTo }]);
    expect(suggesting(plank(50, 57))).toEqual([]);
    expect(suggesting(plank(50, 58))).toEqual([
      '"Longer plank" asks 58 plank in one set, more than 57, two thirds of their latest test of 85, rounded up',
    ]);
    expect(suggesting(plank(45, 50, 2))).toEqual([
      '"Longer plank" asks 100 plank in a day, more than 57, the 45 asked of them in a day raised as much as one set may after their test of 85',
    ]);
  });

  it('lets one exercise they have not trained in, with no history to measure, but not two', () => {
    const bridges = rounds('Bridges', 3, [{ exercise: 'glute-bridge', amount: 15 }]);
    expect(suggesting(bridges)).toEqual([]);
    expect(
      suggesting(bridges, rounds('Wall sit', 1, [{ exercise: 'wall-sit', amount: 30 }])),
    ).toEqual([
      'the plan brings in 2 exercises they have not trained (glute-bridge, wall-sit), at most 1',
    ]);
  });

  it('refuses lunges they left as too hard at 12, suggested at 11 growing to 20', () => {
    expect(
      suggesting({
        ...rounds('Lunges again', 3, [{ exercise: 'lunge', amount: 11, growTo: 20 }]),
        days: 30,
      }),
    ).toEqual([
      '"Lunges again" asks 20 lunge in one set, more than 14, a fifth above the 12 asked of them in one set',
      '"Lunges again" asks 20 lunge in one set, more than 11, they left "Leg week" as too hard at 12',
      '"Lunges again" asks 20 lunge in one set, more than 12, what "Leg week" asked, which felt mostly hard',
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
      tooMuch(bored, {
        suggestions: [rounds('Lunges, one more', 3, [{ exercise: 'lunge', amount: 13 }])],
      }),
    ).toEqual([
      '"Lunges, one more" asks 13 lunge in one set, more than 12, what "Leg week" asked, which felt mostly hard',
    ]);
  });

  it('refuses challenges that together take longer than their minutes allow, though each fits alone, and says how much rest to cut', () => {
    const short: typeof request = { ...request, profile: { ...request.profile, minutes: 10 } };
    const basics = rounds('Basics again', 3, [
      { exercise: 'squat', amount: 25 },
      { exercise: 'pushup', amount: 12 },
    ]);
    const bridges = rounds('Bridges', 3, [{ exercise: 'glute-bridge', amount: 15 }]);
    const plank = rounds('Plank', 1, [{ exercise: 'plank', amount: 57 }], 0);
    expect(tooMuch(short, { suggestions: [basics] })).toEqual([]);
    expect(tooMuch(short, { suggestions: [bridges] })).toEqual([]);
    expect(tooMuch(short, { suggestions: [basics, bridges, plank] })).toEqual([
      'all the challenges together take about 765 seconds on their longest day, over the 750 most of "workoutSeconds", counting a rest after every round but the last: cut at least 15 seconds, with 8 seconds less rest after each round of "Basics again", 8 seconds less rest after each round of "Bridges", or fewer rounds',
    ]);
    expect(
      tooMuch(short, { suggestions: [{ ...basics, rest: 120 }, { ...bridges, rest: 10 }, plank] }),
    ).toEqual([
      'all the challenges together take about 785 seconds on their longest day, over the 750 most of "workoutSeconds", counting a rest after every round but the last: cut at least 35 seconds, with 18 seconds less rest after each round of "Basics again" or fewer rounds',
    ]);
  });
});

describe('tooMuch, one day of all the challenges together', () => {
  it('adds the challenges up day by day, not each one at its peak', () => {
    const squats = trainedFor('squat', 25, 1);
    const short = { '2026-11-01': [logged('squat', 20, { type: 'reps', n: 25 })] };
    expect(
      tooMuch(ofMonth(ran({ squats: { ...squats, on: { ...squats.on, ...short } } })), {
        suggestions: [
          rounds('Test', 1, [{ exercise: 'squat', amount: 11, test: true }]),
          rounds('Growing', 1, [{ exercise: 'squat', amount: 5, growTo: 20 }]),
        ],
      }),
    ).toEqual([]);
  });

  it('fits the longest day of all the challenges into their minutes', () => {
    const short: Planned = {
      ...ofMonth(ran({ wallSits: trainedFor('wall-sit', 250, 3) })),
      profile: { ...request.profile, minutes: 10 },
    };
    expect(
      tooMuch(short, {
        suggestions: [
          rounds('Held', 2, [{ exercise: 'wall-sit', amount: 300, test: true }], 0),
          rounds('Growing', 1, [{ exercise: 'wall-sit', amount: 10, growTo: 151 }], 0),
        ],
      }),
    ).toEqual([]);
  });
});
