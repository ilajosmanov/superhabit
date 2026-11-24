import { z } from 'zod';

import { exerciseId, type Month } from './month';

export const CHARTS = ['tests', 'total', 'missed', 'none'] as const;

const words = (max: number) => z.string().trim().min(1).max(max);

const line = z.strictObject({
  exercise: exerciseId,
  text: words(200).describe(
    'One or two short sentences: one or two numbers from the data and what they mean for the person.',
  ),
  chart: z
    .enum(CHARTS)
    .describe(
      'The chart the phone draws under this line from the data: "tests" shows the max-test results over time (needs 2 or more test days), "total" this 30 days against the 30 before (needs a total in both), "missed" the sets that stopped short of their goal out of all sets (needs a missed goal), "none" no chart.',
    ),
});

export const reviewSchema = z.strictObject({
  summary: words(240).describe(
    'How many days they trained, and one pattern in the missed days if there is a clear one.',
  ),
  stronger: z.array(line).describe('Exercises where the data shows they got stronger.'),
  same: z.array(line).describe('Exercises with no real change, including ones now too easy.'),
  weaker: z.array(line).describe('Exercises that went worse, were too much, or were dropped.'),
  focus: words(30).describe('Two or three words naming what to work on next.'),
  remember: words(300).describe(
    'What is worth remembering about this person for the next review: what they find hard, what they avoid, what worked. Written to them, with "you", in plain words, since they read it.',
  ),
});
export type Review = z.infer<typeof reviewSchema>;

const GROUPS = ['stronger', 'same', 'weaker'] as const;

function chartProblem(
  chart: (typeof CHARTS)[number],
  numbers: Month['exercises'][number],
): string | null {
  const { exercise } = numbers;
  if (chart === 'tests' && numbers.tests.length < 2)
    return `a tests chart needs 2 test days, ${exercise} has ${numbers.tests.length}`;
  if (chart === 'total' && (numbers.total === 0 || numbers.totalBefore === 0))
    return `${exercise} needs a total in both 30 days for a total chart`;
  if (chart === 'missed' && numbers.missedGoals === 0)
    return `${exercise} missed no goals, a missed chart has nothing to show`;
  return null;
}

function verdictProblem(
  group: (typeof GROUPS)[number],
  numbers: Month['exercises'][number],
): string | null {
  const { exercise, tests, best, bestBefore, sets, missedGoals } = numbers;
  const [first, ...later] = tests;
  const last = later.at(-1);
  if (first && last) {
    const due =
      last.amount > first.amount ? 'stronger' : last.amount < first.amount ? 'weaker' : 'same';
    return group === due
      ? null
      : `the tests of ${exercise} went from ${first.amount} to ${last.amount}, so it belongs in ${due}`;
  }
  if (group !== 'stronger') return null;
  if (best === null || bestBefore === null || best <= bestBefore)
    return `${exercise} is stronger only with a best set above its best before`;
  if (missedGoals * 4 > sets)
    return `${exercise} missed ${missedGoals} of its ${sets} goals, too many to be stronger`;
  return null;
}

export const reviewOf = (month: Month) =>
  reviewSchema.superRefine((review, context) => {
    const known = month.exercises.map(({ exercise }) => exercise);
    const named = GROUPS.flatMap((group) => review[group].map(({ exercise }) => exercise));
    for (const name of new Set([...known, ...named])) {
      const times = named.filter((other) => other === name).length;
      if (!known.includes(name))
        context.addIssue({ code: 'custom', message: `${name} is not in the data` });
      else if (times !== 1)
        context.addIssue({
          code: 'custom',
          message: `${name} must be in exactly one group, found in ${times}`,
        });
    }

    for (const group of GROUPS)
      for (const [index, { exercise, chart }] of review[group].entries()) {
        const numbers = month.exercises.find((other) => other.exercise === exercise);
        if (!numbers) continue;
        const drawn = chartProblem(chart, numbers);
        if (drawn)
          context.addIssue({ code: 'custom', path: [group, index, 'chart'], message: drawn });
        const verdict = verdictProblem(group, numbers);
        if (verdict) context.addIssue({ code: 'custom', path: [group, index], message: verdict });
      }
  });
