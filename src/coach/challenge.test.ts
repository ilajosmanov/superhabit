import { describe, expect, it } from 'vite-plus/test';

import { challengeOf, draftFor, suggestionSchema, type Suggestion } from './challenge';
import {
  addExercise,
  fromChallenge,
  fromShape,
  restOnWeekday,
  restWeekdays,
  setDays,
  setGoal,
  setGrowing,
  setGrowthEnd,
  setName,
  setOrder,
  setRoundRest,
  setRounds,
  setTest,
  toChallenge,
} from '@/challenges/builder';
import { MAX, reps, seconds, sessionOn } from '@/workout/plan/plan';

const rest = (n: number) => ({ exercise: 'rest', goal: seconds(n) });

const legs = {
  name: 'Legs and push',
  days: 7,
  plan: {
    shape: 'rounds',
    rounds: 3,
    steps: [
      { exercise: 'squat', amount: 20, growTo: 32, test: false },
      { exercise: 'pushup', amount: 10, growTo: null, test: true },
    ],
  },
  rest: 60,
  why: 'Squats were easy.',
} satisfies Suggestion;

const climb: Suggestion = {
  name: 'Climb',
  days: 14,
  plan: {
    shape: 'ladder',
    order: 'updown',
    top: 3,
    steps: [
      { exercise: 'pushup', first: 5, climb: 5 },
      { exercise: 'plank', first: 20, climb: 10 },
    ],
  },
  rest: 30,
  why: 'A ladder.',
};

const week = { MON: 4, TUE: 1, WED: 4, THU: 2, FRI: 4, SAT: 0, SUN: 0 };
const WEDNESDAY = '2026-11-25';

describe('challengeOf', () => {
  it('runs rounds as the suggestion says: day-one amounts, growth to the last day, the max test, rest between rounds', () => {
    const challenge = challengeOf(legs);
    expect(challenge).toMatchObject({
      name: 'Legs and push',
      days: 7,
      restartOnMiss: false,
      dailyTotal: false,
    });
    expect(sessionOn(challenge, 1)).toEqual([
      {
        rounds: 3,
        steps: [
          { exercise: 'squat', goal: reps(20) },
          { exercise: 'pushup', goal: reps(10) },
          rest(60),
        ],
      },
    ]);
    expect(sessionOn(challenge, 4)[0].steps[0]).toEqual({ exercise: 'squat', goal: reps(26) });
    expect(sessionOn(challenge, 7)).toEqual([
      {
        rounds: 3,
        steps: [{ exercise: 'squat', goal: reps(32) }, { exercise: 'pushup', goal: MAX }, rest(60)],
      },
    ]);
  });

  it('reaches the growth end the day before a test on the same step', () => {
    const challenge = challengeOf({
      ...legs,
      plan: {
        shape: 'rounds',
        rounds: 2,
        steps: [{ exercise: 'plank', amount: 30, growTo: 60, test: true }],
      },
    });
    expect(sessionOn(challenge, 6)[0].steps[0]).toEqual({ exercise: 'plank', goal: seconds(60) });
    expect(sessionOn(challenge, 7)[0].steps[0]).toEqual({ exercise: 'plank', goal: MAX });
  });

  it('keeps an amount that grows to itself the same every day, and refuses one that would shrink', () => {
    const same = (growTo: number): Suggestion => ({
      ...legs,
      plan: { ...legs.plan, steps: [{ exercise: 'squat', amount: 15, growTo, test: false }] },
    });
    expect(sessionOn(challengeOf(same(15)), 7)[0].steps[0]).toEqual({
      exercise: 'squat',
      goal: reps(15),
    });
    expect(
      suggestionSchema.safeParse(same(14)).error?.issues.map(({ message }) => message),
    ).toEqual(['squat may grow, never shrink below 15']);
  });

  it('drops the rest when one round leaves nothing to rest between', () => {
    const one = challengeOf({ ...legs, plan: { ...legs.plan, rounds: 1 } });
    expect(sessionOn(one, 1)).toEqual([
      {
        rounds: 1,
        steps: [
          { exercise: 'squat', goal: reps(20) },
          { exercise: 'pushup', goal: reps(10) },
        ],
      },
    ]);
  });

  it('climbs a ladder rung by rung with rest between rungs and none after the last', () => {
    const rung = (pushups: number, plank: number, after: boolean) => ({
      rounds: 1,
      steps: [
        { exercise: 'pushup', goal: reps(pushups) },
        { exercise: 'plank', goal: seconds(plank) },
        ...(after ? [rest(30)] : []),
      ],
    });
    expect(sessionOn(challengeOf(climb), 1)).toEqual([
      rung(5, 20, true),
      rung(10, 30, true),
      rung(15, 40, true),
      rung(10, 30, true),
      rung(5, 20, false),
    ]);
  });

  it('builds the challenge the builder makes when the same plan is set by hand', () => {
    let rounds = setRounds(fromShape('circuit', ['squat', 'pushup']), 0, 3);
    rounds = setGoal(rounds, { part: 0, step: 0 }, reps(20));
    rounds = setGrowing(rounds, { part: 0, step: 0 }, true);
    rounds = setGrowthEnd(rounds, { part: 0, step: 0 }, 'to', 32);
    rounds = setGoal(rounds, { part: 0, step: 1 }, reps(10));
    rounds = setTest(rounds, { part: 0, step: 1 }, true);
    rounds = setRoundRest(setDays(rounds, 7), 0, 60);
    expect(challengeOf(legs)).toEqual(
      toChallenge(setName(fromChallenge(toChallenge(rounds)), 'Legs and push')),
    );

    let ladder = addExercise(fromShape('ladder', ['pushup']), { part: 0, index: 1 }, 'plank');
    ladder = setGoal(ladder, { part: 0, step: 0 }, { type: 'reps', n: 5, climb: 5 });
    ladder = setGoal(ladder, { part: 0, step: 1 }, { type: 'seconds', n: 20, climb: 10 });
    ladder = setOrder(setDays(ladder, 14), 0, { shape: 'updown', top: 3 });
    expect(challengeOf(climb)).toEqual(toChallenge(setName(ladder, 'Climb')));
  });
});

describe('draftFor', () => {
  it('rests on the weekdays they trained least, placed from the start day', () => {
    const draft = draftFor(legs, { daysAWeek: 4, trainedByWeekday: week }, WEDNESDAY);
    expect(restWeekdays(draft, WEDNESDAY)).toEqual([false, true, false, false, false, true, true]);
    expect(draft.schedule).toEqual([
      'training',
      'training',
      'training',
      'rest',
      'rest',
      'training',
      'rest',
    ]);
  });

  it('rests the later weekday first when counts tie', () => {
    const draft = draftFor(legs, { daysAWeek: 6, trainedByWeekday: week }, WEDNESDAY);
    expect(restWeekdays(draft, WEDNESDAY)).toEqual([
      false,
      false,
      false,
      false,
      false,
      false,
      true,
    ]);
  });

  it('opens like the builder after resting the same weekdays by hand', () => {
    const byHand = [6, 5, 1] as const;
    expect(draftFor(legs, { daysAWeek: 4, trainedByWeekday: week }, WEDNESDAY)).toEqual(
      byHand.reduce(
        (d, weekday) => restOnWeekday(d, weekday, WEDNESDAY, true),
        fromChallenge(challengeOf(legs)),
      ),
    );
  });

  it('trains every day at seven days a week', () => {
    expect(draftFor(legs, { daysAWeek: 7, trainedByWeekday: week }, WEDNESDAY)).toEqual(
      fromChallenge(challengeOf(legs)),
    );
  });
});
