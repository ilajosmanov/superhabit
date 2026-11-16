import { expect, it } from 'vite-plus/test';
import { recordedSession } from './recorded';
import { expand, reps, seconds } from './plan';

it('shows logged targets by step, using a valid day for unreached rounds and the first training day otherwise', () => {
  const challenge = {
    days: 3,
    schedule: ['training', 'rest', 'training'],
    parts: [
      {
        rounds: 2,
        steps: [
          { exercise: 'pushup', goal: { type: 'reps', n: 10, last: 30 } },
          { exercise: 'rest', goal: seconds(10) },
        ],
      },
    ],
  } as const;
  const kept = [
    {
      id: 's',
      workoutId: 'try',
      planStep: 0,
      exercise: 'pushup',
      goal: reps(20),
      reps: 5,
      heldMs: 0,
      startedAt: 1,
      endedAt: 2,
    },
  ] as const;
  expect(expand(recordedSession(challenge, kept, 3)).map((s) => s.goal)).toEqual([
    reps(20),
    seconds(10),
    reps(30),
  ]);
  expect(expand(recordedSession(challenge, kept, 4)).map((s) => s.goal)).toEqual([
    reps(20),
    seconds(10),
    reps(10),
  ]);
  expect(expand(recordedSession(challenge, kept, 2)).map((s) => s.goal)).toEqual([
    reps(20),
    seconds(10),
    reps(10),
  ]);
});

it('keeps rounds logged with the same goals as one block, so a circuit still reads as rounds', () => {
  const challenge = {
    days: 3,
    parts: [
      {
        rounds: 5,
        steps: [
          { exercise: 'pushup', goal: reps(10) },
          { exercise: 'rest', goal: seconds(30) },
        ],
      },
    ],
  } as const;
  const kept = [
    {
      id: 's',
      workoutId: 'try',
      planStep: 0,
      exercise: 'pushup',
      goal: reps(10),
      reps: 10,
      heldMs: 0,
      startedAt: 1,
      endedAt: 2,
    },
  ] as const;
  const session = recordedSession(challenge, kept, 1);
  expect(session).toHaveLength(1);
  expect(session[0].rounds).toBe(5);
});
