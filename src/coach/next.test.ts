import { describe, expect, it } from 'vite-plus/test';
import { z } from 'zod';

import type { Suggestion } from './challenge';
import type { Month } from './month';
import { nextOf, nextSchema, type Next } from './next';
import type { Profile } from './profile';

const month: Month = {
  from: '2026-10-25',
  to: '2026-11-23',
  trainedDays: 21,
  trainedDaysBefore: 21,
  trainedByWeekday: { MON: 4, TUE: 4, WED: 4, THU: 5, FRI: 4, SAT: 0, SUN: 0 },
  trainedOn: [],
  exercises: [],
};
const profile: Profile = { goal: 'stronger', daysAWeek: 5, minutes: 20, avoid: ['burpee'] };

const basics = {
  name: 'Basics, more squats',
  days: 30,
  plan: {
    shape: 'rounds',
    rounds: 3,
    steps: [
      { exercise: 'squat', amount: 30, growTo: 40, test: false },
      { exercise: 'pushup', amount: 12, growTo: null, test: true },
    ],
  },
  rest: 60,
  why: 'Squats were too easy, so they go up.',
} as const satisfies Suggestion;
const ladder = {
  name: 'Plank ladder',
  days: 14,
  plan: {
    shape: 'ladder',
    order: 'up',
    top: 4,
    steps: [{ exercise: 'plank', first: 30, climb: 10 }],
  },
  rest: 30,
  why: 'Plank went up, so it climbs.',
} as const satisfies Suggestion;
const next: Next = { suggestions: [basics, ladder] };

const problems = (changed: unknown, who: Profile = profile) =>
  nextOf(month, who)
    .safeParse(changed)
    .error?.issues.map(({ message }) => message) ?? [];
const withSuggestion = (suggestion: object) => ({ suggestions: [suggestion] });
const withPlan = (plan: object) => withSuggestion({ ...basics, plan });
const rounds = (step: object) => withPlan({ ...basics.plan, steps: [step] });
const climbing = (top: number, step: object) =>
  withPlan({ ...ladder.plan, order: 'updown', top, steps: [step] });

describe('nextOf', () => {
  it('accepts suggestions the builder takes and that fit the week', () => {
    expect(nextOf(month, profile).parse(next)).toEqual(next);
  });

  it('takes up to four challenges: the main training, exercises on their own and one new one', () => {
    expect(problems({ suggestions: [basics, ladder, basics, ladder] })).toEqual([]);
    expect(problems({ suggestions: [basics, ladder, basics, ladder, basics] })).toHaveLength(1);
  });

  it('refuses an exercise they avoid or the builder does not offer', () => {
    expect(problems(rounds({ exercise: 'burpee', amount: 10, growTo: null, test: false }))).toEqual(
      ['burpee is one they avoid'],
    );
    expect(
      problems(rounds({ exercise: 'side-squat', amount: 10, growTo: null, test: false })),
    ).toHaveLength(1);
  });

  it('refuses amounts outside what the builder offers, on any day or rung', () => {
    expect(problems(rounds({ exercise: 'squat', amount: 500, growTo: null, test: false }))).toEqual(
      ['squat takes 5 to 150 reps'],
    );
    expect(problems(rounds({ exercise: 'plank', amount: 5, growTo: null, test: false }))).toEqual([
      'plank takes 10 to 300 seconds',
    ]);
    expect(problems(rounds({ exercise: 'squat', amount: 100, growTo: 200, test: false }))).toEqual([
      'squat takes 5 to 150 reps',
    ]);
    expect(problems(climbing(4, { exercise: 'pushup', first: 3, climb: 2 }))).toEqual([
      'pushup takes 5 to 150 reps',
    ]);
    expect(problems(climbing(10, { exercise: 'squat', first: 10, climb: 20 }))).toEqual([
      'squat takes 5 to 150 reps',
    ]);
  });

  it('refuses growth that shrinks and a ladder with more rungs than a day holds', () => {
    expect(problems(rounds({ exercise: 'squat', amount: 30, growTo: 25, test: false }))).toEqual([
      'squat may grow, never shrink below 30',
    ]);
    expect(problems(climbing(11, { exercise: 'squat', first: 5, climb: 1 }))).toEqual([
      'a ladder has at most 20 rungs, not 21',
    ]);
  });

  it('refuses growth and a test on 7 days when the week gives only 2 training days', () => {
    const week = withSuggestion({
      ...basics,
      days: 7,
      plan: { ...basics.plan, steps: [{ exercise: 'squat', amount: 20, growTo: 30, test: true }] },
    });
    expect(problems(week, { ...profile, daysAWeek: 3 })).toEqual([]);
    expect(problems(week, { ...profile, daysAWeek: 2 })).toEqual([
      'on 2 days a week: test needs at least 2 training days',
      'on 2 days a week: growth needs at least 2 training days before any test',
    ]);
  });
});

describe('nextSchema', () => {
  it('turns into JSON Schema without oneOf, which strict structured output refuses', () => {
    expect(JSON.stringify(z.toJSONSchema(nextSchema, { target: 'draft-7' }))).not.toContain(
      'oneOf',
    );
  });
});
