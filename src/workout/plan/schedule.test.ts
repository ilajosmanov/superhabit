import { expect, it } from 'vite-plus/test';

import { defineChallenge, readChallengePlan, reps, storedPlan, type Challenge } from './plan';
import { weeklySchedule } from './schedule';

const challenge: Challenge = {
  name: 'Alternate days',
  days: 3,
  dailyTotal: false,
  restartOnMiss: true,
  parts: [{ rounds: 1, steps: [{ exercise: 'squat', goal: reps(10) }] }],
  schedule: ['training', 'rest', 'training'],
};

it('stores the calendar beside the parts and reads it back only for the matching duration', () => {
  const json: unknown = JSON.parse(JSON.stringify(storedPlan(defineChallenge(challenge))));
  expect(readChallengePlan(json, 3, false)).toEqual({
    parts: challenge.parts,
    schedule: ['training', 'rest', 'training'],
  });
  expect(readChallengePlan(challenge.parts, 3, false)).toEqual({ parts: challenge.parts });
  expect(readChallengePlan(json, 4, false)).toBeNull();
});

it.each([[], ['training', 'unknown', 'rest']].map((schedule) => ({ schedule })))(
  'refuses an invalid calendar $schedule',
  ({ schedule }) => {
    expect(
      readChallengePlan({ type: 'scheduled', session: challenge.parts, schedule }, 3, false),
    ).toBeNull();
  },
);

it('refuses to save a calendar whose length disagrees with the duration', () => {
  expect(() => defineChallenge({ ...challenge, days: 4 })).toThrow('schedule');
});

it('expands weekly training into calendar days', () => {
  expect(weeklySchedule(7, [1, 4])).toEqual([
    'training',
    'rest',
    'rest',
    'training',
    'rest',
    'rest',
    'rest',
  ]);
  expect(() => weeklySchedule(7, [0])).toThrow();
  expect(() => weeklySchedule(1, [4])).toThrow();
});
