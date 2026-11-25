import { z } from 'zod';

import { exerciseId, goalsOf, type Month } from './month';

export const CHARTS = ['best', 'total', 'missed', 'none'] as const;
export type Chart = (typeof CHARTS)[number];

export type Text = (max: number) => z.ZodType<string>;

export const kept: Text = () => z.string().trim().min(1);

export const words: Text = (max) =>
  kept(max).refine((text) => text.length <= max, {
    error: ({ input }) => `"${String(input)}" is over ${max} characters, write it shorter`,
  });

const reviewWith = (text: Text) => {
  const line = z.strictObject({
    exercise: exerciseId,
    text: text(90).describe(
      'One short sentence of at most 90 characters under the chart: what the chart shows means for the person. No more than one number.',
    ),
    chart: z
      .enum(CHARTS)
      .describe(
        'The chart the phone draws above this line from the data: "best" shows the best set of each day they trained it (needs 2 or more days), "total" this 30 days against the 30 before (needs a total in both), "missed" every goal as reached or stopped short (needs a missed goal), "none" no chart.',
      ),
  });
  return z.strictObject({
    summary: text(110).describe(
      'One or two short sentences, at most 110 characters, under a calendar of the 30 days: the change in days trained, and one pattern in the missed days if there is a clear one.',
    ),
    shape: text(110).describe(
      'One or two short sentences, at most 110 characters, under a chart that compares how far every exercise reaches with the 30 days before.',
    ),
    stronger: z.array(line).describe('Exercises where the data shows they got stronger.'),
    same: z
      .array(line)
      .describe(
        'Exercises with no real change, including ones now too easy and smaller goals that were reached.',
      ),
    weaker: z
      .array(line)
      .describe('Exercises that went worse: a missed goal, or a test below what they did before.'),
    focus: text(30).describe('Two or three words naming what to work on next.'),
    remember: text(300).describe(
      'What is worth remembering about this person for the next review: what they find hard, what they avoid, what worked. Only the coach reads it.',
    ),
  });
};

export const reviewSchema = reviewWith(words);
export const keptReviewSchema = reviewWith(kept);
export type Review = z.infer<typeof reviewSchema>;

const GROUPS = ['stronger', 'same', 'weaker'] as const;

export function chartFor(numbers: Month['exercises'][number]): Chart {
  if (numbers.missedGoals * 4 > goalsOf(numbers)) return 'missed';
  if (numbers.days.length >= 2 && new Set(numbers.days.map(({ best }) => best)).size > 1)
    return 'best';
  if (numbers.total > 0 && numbers.totalBefore > 0 && numbers.total !== numbers.totalBefore)
    return 'total';
  return 'none';
}

function chartProblem(chart: Chart, numbers: Month['exercises'][number]): string | null {
  const { exercise } = numbers;
  if (chart === 'best' && numbers.days.length < 2)
    return `a best chart needs 2 days, ${exercise} has ${numbers.days.length}`;
  if (chart === 'total' && (numbers.total === 0 || numbers.totalBefore === 0))
    return `${exercise} needs a total in both 30 days for a total chart`;
  if (chart === 'missed' && numbers.missedGoals === 0)
    return `${exercise} missed no goals, a missed chart has nothing to show`;
  return null;
}

function verdictProblem(
  group: (typeof GROUPS)[number],
  numbers: Month['exercises'][number],
  from: string,
): string | null {
  const { exercise, tests, best, bestBefore, missedGoals } = numbers;
  const last = tests.at(-1);
  const first = tests.findLast(({ day }) => day < from) ?? tests.find(({ day }) => day >= from);
  if (first && last && first !== last && last.day >= from) {
    const due =
      last.amount > first.amount ? 'stronger' : last.amount < first.amount ? 'weaker' : 'same';
    return group === due
      ? null
      : `the tests of ${exercise} went from ${first.amount} to ${last.amount}, so it belongs in ${due}`;
  }
  if (group === 'weaker') {
    const lowerTest = tests.some(
      ({ day, amount }) => day >= from && bestBefore !== null && amount < bestBefore,
    );
    return missedGoals > 0 || lowerTest
      ? null
      : `${exercise} reached every goal and no test came out lower, so it is not weaker: a smaller goal that was reached only means the plan asked for less`;
  }
  if (group === 'same') return null;
  if (best === null || bestBefore === null || best <= bestBefore)
    return `${exercise} is stronger only when a set of the last 30 days went past every set of the 30 days before`;
  const goals = goalsOf(numbers);
  if (missedGoals * 4 > goals)
    return `${exercise} missed ${missedGoals} of its ${goals} goals, too many to be stronger`;
  return null;
}

const drawable = (month: Month) => (review: Review, context: z.RefinementCtx) => {
  for (const group of GROUPS)
    for (const [index, { exercise, chart }] of review[group].entries()) {
      const numbers = month.exercises.find((other) => other.exercise === exercise);
      if (!numbers) {
        context.addIssue({ code: 'custom', message: `${exercise} is not in the data` });
        continue;
      }
      const drawn = numbers.best !== null && chartProblem(chart, numbers);
      if (drawn)
        context.addIssue({ code: 'custom', path: [group, index, 'chart'], message: drawn });
    }
};

export const groupsFor = (numbers: Month['exercises'][number], from: string) =>
  numbers.best === null
    ? []
    : GROUPS.filter((group) => verdictProblem(group, numbers, from) === null);

export const drawnReview = (month: Month) => keptReviewSchema.superRefine(drawable(month));

export const reviewOf = (month: Month) =>
  reviewSchema.superRefine(drawable(month)).superRefine((review, context) => {
    const trained = month.exercises.flatMap(({ exercise, best }) =>
      best === null ? [] : [exercise],
    );
    const named = GROUPS.flatMap((group) => review[group].map(({ exercise }) => exercise));
    for (const name of new Set([...trained, ...named])) {
      const numbers = month.exercises.find(({ exercise }) => exercise === name);
      const times = named.filter((other) => other === name).length;
      if (numbers?.best === null)
        context.addIssue({
          code: 'custom',
          message: `${name} was not trained in the last 30 days, so it gets no line`,
        });
      else if (numbers && times !== 1)
        context.addIssue({
          code: 'custom',
          message: `${name} must be in exactly one group, found in ${times}`,
        });
    }

    for (const group of GROUPS)
      for (const [index, { exercise }] of review[group].entries()) {
        const numbers = month.exercises.find((other) => other.exercise === exercise);
        if (!numbers || numbers.best === null) continue;
        const verdict = verdictProblem(group, numbers, month.from);
        if (verdict) context.addIssue({ code: 'custom', path: [group, index], message: verdict });
      }
  });
