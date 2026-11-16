import { expect, it } from 'vite-plus/test';
import { defineChallenge, readChallengePlan, sessionOn, type Parts } from './plan';

it.each(['reps', 'seconds'] as const)(
  'refuses a taper when saving or reading authored %s, but accepts a level endpoint',
  (type) => {
    const exercise = type === 'reps' ? 'pushup' : 'plank';
    const parts: Parts = [{ rounds: 1, steps: [{ exercise, goal: { type, n: 30, last: 10 } }] }];
    const settings = { name: 'Build up', days: 30, dailyTotal: false, restartOnMiss: false };
    expect(readChallengePlan(parts, 30, false)).toBeNull();
    expect(() => defineChallenge({ ...settings, parts })).toThrow('growth endpoint');
    const level = defineChallenge({
      ...settings,
      parts: [{ rounds: 1, steps: [{ exercise, goal: { type, n: 30, last: 30 } }] }],
    });
    expect(sessionOn(level, 30)[0].steps[0].goal).toEqual({ type, n: 30 });
  },
);

it('refuses a last-day test on a Max row: a synced plan would show "Max · last day: Max"', () => {
  const parts: Parts = [
    { rounds: 1, steps: [{ exercise: 'pushup', goal: { type: 'max' }, test: true }] },
  ];
  expect(readChallengePlan(parts, 21, false)).toBeNull();
});
