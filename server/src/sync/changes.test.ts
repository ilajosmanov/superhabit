import { expect, it } from 'vite-plus/test';
import { change } from './changes';

const finite = { exercise: 'pushup', goal: { type: 'reps', n: 10 } };
const authored = (steps: unknown[], days: number, dailyTotal: boolean) => ({
  entity: 'challenge',
  entityId: 'c',
  op: 'edit',
  payload: {
    version: {
      id: 'v',
      challengeId: 'c',
      number: 1,
      name: 'Training',
      days,
      dailyTotal,
      restartOnMiss: false,
      createdAt: 1,
      plan: [{ rounds: 1, steps }],
    },
  },
});

it('sync refuses daily totals, growth and tests that the app cannot run', () => {
  expect(change.safeParse(authored([finite], 3, true)).success).toBe(true);
  expect(
    change.safeParse(authored([{ ...finite, goal: { type: 'reps', n: 10, last: 20 } }], 3, true))
      .success,
  ).toBe(true);
  for (const invalid of [
    authored([{ ...finite, goal: { type: 'max' } }], 3, true),
    authored([{ ...finite, test: true }], 3, true),
    authored([finite, finite], 3, true),
    authored([{ ...finite, goal: { type: 'reps', n: 10, last: 20 } }], 1, false),
    authored([{ ...finite, goal: { type: 'reps', n: 10, last: 20 }, test: true }], 2, false),
    authored([{ ...finite, test: true }], 1, false),
  ])
    expect(change.safeParse(invalid).success).toBe(false);
});
