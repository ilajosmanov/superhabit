import { z } from 'zod';

import { WEEKDAYS, type Month } from './month';
import { offered } from './profile';
import { kept, words, type Text } from './review';
import {
  CIRCUIT_MAX,
  DAY_CHOICES,
  fromChallenge,
  RANGE,
  ROUNDS_MAX,
  unitOf,
  weekdayOffset,
  type Draft,
} from '@/challenges/builder';
import type { ExerciseId } from '@/exercises/registry';
import type { Day } from '@/lib/day';
import {
  defineChallenge,
  validateChallenge,
  type Challenge,
  type Part,
  type Parts,
  type PartStep,
  type ScheduledDay,
} from '@/workout/plan/plan';
import { rungCount } from '@/workout/plan/resolve';

const REST_MAX = 300;

const amount = z.int().positive();
const stepsOf = <T extends z.ZodType>(step: T) =>
  z.array(step).min(1).max(CIRCUIT_MAX).describe('The exercises of one round, in order.');

const rounds = z.strictObject({
  shape: z.literal('rounds').describe('The same steps repeated a number of times each day.'),
  rounds: z.int().min(1).max(ROUNDS_MAX).describe('How many times one day repeats the steps.'),
  steps: stepsOf(
    z.strictObject({
      exercise: offered,
      amount: amount.describe('Reps, or seconds for planks and wall sits, on day one.'),
      growTo: amount
        .nullable()
        .describe(
          'The amount grows evenly to this by the last day. Null, or the amount itself, keeps it the same every day.',
        ),
      test: z
        .boolean()
        .describe(
          'True: the last training day asks for as many as they can do instead, to measure progress.',
        ),
    }),
  ),
});

const ladder = z.strictObject({
  shape: z.literal('ladder').describe('One round per rung, each exercise climbing by its step.'),
  order: z
    .enum(['up', 'updown', 'down'])
    .describe(
      'up climbs from rung 1 to the top, down goes from the top to 1, updown climbs to the top and back.',
    ),
  top: z.int().min(2).describe('The highest rung.'),
  steps: stepsOf(
    z.strictObject({
      exercise: offered,
      first: amount.describe('Reps, or seconds for planks and wall sits, on the first rung.'),
      climb: amount.describe('How much each rung adds: rung r asks for first + climb × (r − 1).'),
    }),
  ),
});

type Plan = z.infer<typeof rounds> | z.infer<typeof ladder>;
type Issue = { path: (string | number)[]; message: string };

function outOfRange(exercise: ExerciseId, n: number, path: Issue['path']): Issue[] {
  const unit = unitOf(exercise);
  const { min, max } = RANGE[unit];
  return n < min || n > max
    ? [{ path, message: `${exercise} takes ${min} to ${max} ${unit}` }]
    : [];
}

function planIssues(plan: Plan): Issue[] {
  if (plan.shape === 'ladder') {
    const rungs = rungCount({ shape: plan.order, top: plan.top });
    return [
      ...plan.steps.flatMap(({ exercise, first, climb }, i) => [
        ...outOfRange(exercise, first, ['plan', 'steps', i, 'first']),
        ...outOfRange(exercise, first + climb * (plan.top - 1), ['plan', 'steps', i, 'climb']),
      ]),
      ...(rungs > ROUNDS_MAX
        ? [
            {
              path: ['plan', 'top'],
              message: `a ladder has at most ${ROUNDS_MAX} rungs, not ${rungs}`,
            },
          ]
        : []),
    ];
  }
  return plan.steps.flatMap(({ exercise, amount, growTo }, i) => [
    ...outOfRange(exercise, amount, ['plan', 'steps', i, 'amount']),
    ...(growTo === null ? [] : outOfRange(exercise, growTo, ['plan', 'steps', i, 'growTo'])),
    ...(growTo === null || growTo >= amount
      ? []
      : [
          {
            path: ['plan', 'steps', i, 'growTo'],
            message: `${exercise} may grow, never shrink below ${amount}`,
          },
        ]),
  ]);
}

const restStep = (n: number): PartStep => ({ exercise: 'rest', goal: { type: 'seconds', n } });

function partOf(plan: Plan, rest: number): Part | null {
  if (plan.shape === 'ladder') {
    const [first, ...more] = plan.steps.map(({ exercise, first, climb }): PartStep => ({
      exercise,
      goal: { type: unitOf(exercise), n: first, climb },
    }));
    if (!first) return null;
    return {
      ladder: { shape: plan.order, top: plan.top },
      steps: [first, ...more, ...(rest > 0 ? [restStep(rest)] : [])],
      defaults: { climbs: true },
    };
  }
  const [first, ...more] = plan.steps.map(({ exercise, amount, growTo, test }): PartStep => ({
    exercise,
    goal: {
      type: unitOf(exercise),
      n: amount,
      ...(growTo !== null && growTo > amount && { last: growTo }),
    },
    ...(test && { test: true }),
  }));
  if (!first) return null;
  return {
    rounds: plan.rounds,
    steps: [first, ...more, ...(rest > 0 && plan.rounds > 1 ? [restStep(rest)] : [])],
  };
}

const settingsOf = ({ name, days, plan, rest }: Suggestion) => {
  const part = partOf(plan, rest);
  const parts: Parts | null = part && [part];
  return parts && { name, days, restartOnMiss: false, dailyTotal: false, parts };
};

const suggestionWith = (text: Text) =>
  z
    .strictObject({
      name: text(28).describe(
        'A short name for the challenge, at most 28 characters, such as "Lunges first".',
      ),
      days: z
        .literal(DAY_CHOICES)
        .describe('How many days the challenge lasts: always 30, a whole month.'),
      plan: z
        .union([rounds, ladder])
        .describe('What one day asks for: rounds of the same steps, or a ladder that climbs.'),
      rest: z
        .int()
        .min(0)
        .max(REST_MAX)
        .describe(
          'Seconds of rest after each round but the last when there are 2 or more rounds, or after each rung of a ladder but the last. A challenge of one round has no rest.',
        ),
      why: text(90).describe(
        'One short sentence of at most 90 characters: what changes compared with their last 30 days.',
      ),
    })
    .superRefine((suggestion, context) => {
      for (const issue of planIssues(suggestion.plan))
        context.addIssue({ code: 'custom', ...issue });
      const settings = context.issues.length === 0 && settingsOf(suggestion);
      if (!settings) return;
      for (const message of validateChallenge(settings))
        context.addIssue({ code: 'custom', path: ['plan'], message });
    });

export const suggestionSchema = suggestionWith(words);
export const keptSuggestionSchema = suggestionWith(kept);
export type Suggestion = z.infer<typeof suggestionSchema>;

export function challengeOf(suggestion: Suggestion): Challenge {
  const settings = settingsOf(suggestion);
  if (!settings) throw new Error('a suggestion needs a step');
  return defineChallenge(settings);
}

export function draftFor(
  suggestion: Suggestion,
  week: { daysAWeek: number; trainedByWeekday: Month['trainedByWeekday'] },
  start: Day,
): Draft {
  const draft = fromChallenge(challengeOf(suggestion));
  const resting = WEEKDAYS.map((weekday, index) => ({
    index,
    trained: week.trainedByWeekday[weekday],
  }))
    .sort((a, b) => a.trained - b.trained || b.index - a.index)
    .slice(0, 7 - week.daysAWeek)
    .map(({ index }) => (index - weekdayOffset(start) + 7) % 7);
  if (resting.length === 0) return draft;
  const days = Array.from({ length: 7 }, (_, column): ScheduledDay =>
    resting.includes(column) ? 'rest' : 'training',
  );
  return {
    ...draft,
    week: days,
    schedule: Array.from({ length: draft.days }, (_, i) => days[i % 7]),
  };
}
