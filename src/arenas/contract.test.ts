import { describe, expect, it } from 'vite-plus/test';

import { challengeDay, lastDay, newArena, nicknameShape, phoneDate, startOpen } from './contract';

const parts = [{ rounds: 3, steps: [{ exercise: 'pushup', goal: { type: 'reps', n: 12 } }] }];
const arena = {
  id: crypto.randomUUID(),
  name: 'Push-ups',
  plan: parts,
  days: 7,
  dailyTotal: false,
  endless: false,
  public: true,
  startsOn: '2026-11-24',
  stake: 20,
  size: 4,
};

describe('an arena copies the challenge', () => {
  it('takes any challenge on the phone, rest days and daily totals included', () => {
    const scheduled = {
      type: 'scheduled',
      session: parts,
      schedule: ['training', 'rest', 'training'],
    };
    const total = [{ rounds: 1, steps: [{ exercise: 'pushup', goal: { type: 'reps', n: 100 } }] }];
    expect(newArena.safeParse(arena).success).toBe(true);
    expect(newArena.safeParse({ ...arena, plan: scheduled, days: 3 }).success).toBe(true);
    expect(newArena.safeParse({ ...arena, plan: total, dailyTotal: true }).success).toBe(true);
  });

  it('refuses a plan that does not fit the length or the daily total it claims', () => {
    const scheduled = { type: 'scheduled', session: parts, schedule: ['training', 'rest'] };
    expect(newArena.safeParse({ ...arena, plan: scheduled, days: 3 }).success).toBe(false);
    expect(newArena.safeParse({ ...arena, dailyTotal: true }).success).toBe(false);
  });
});

describe('length', () => {
  it('runs a fixed arena for the challenge’s days and an endless one until day 90', () => {
    expect(lastDay({ startsOn: '2026-11-24', days: 14, endless: false })).toBe('2026-12-07');
    expect(lastDay({ startsOn: '2026-11-24', days: 14, endless: true })).toBe('2027-02-21');
  });

  it('repeats the challenge’s days in a cycle when endless', () => {
    expect([1, 7, 8, 14, 15].map((n) => challengeDay({ days: 7 }, n))).toEqual([1, 7, 1, 7, 1]);
    expect([1, 2, 90].map((n) => challengeDay({ days: 1 }, n))).toEqual([1, 1, 1]);
  });
});

it('opens starts from today to 60 days ahead, across months', () => {
  expect(startOpen('2026-11-25', '2026-11-25')).toBe(true);
  expect(startOpen('2026-11-25', '2027-01-24')).toBe(true);
  expect(startOpen('2026-11-25', '2026-11-24')).toBe(false);
  expect(startOpen('2026-11-25', '2027-01-25')).toBe(false);
});

describe('the phone’s date', () => {
  const now = Date.parse('2026-11-25T11:00:00Z');

  it('is accepted anywhere from UTC−12 to UTC+14 of the server’s clock', () => {
    expect(phoneDate('2026-11-24', now)).toBe('2026-11-24');
    expect(phoneDate('2026-11-26', now)).toBe('2026-11-26');
    expect(phoneDate('2026-11-23', now)).toBeNull();
    expect(phoneDate('2026-11-27', now)).toBeNull();
  });

  it('is refused when missing or not a real day', () => {
    expect(phoneDate(undefined, now)).toBeNull();
    expect(phoneDate('2026-11-25T10:00', now)).toBeNull();
    expect(phoneDate('2026-11-31', Date.parse('2026-12-01T00:00:00Z'))).toBeNull();
  });
});

it('accepts nicknames of 3 to 20 letters, digits, dots and underscores starting with a letter', () => {
  expect(nicknameShape('Ann')).toBeNull();
  expect(nicknameShape('ann_lifts.2')).toBeNull();
  expect(nicknameShape('an')).toBe('short');
  expect(nicknameShape('a'.repeat(21))).toBe('long');
  expect(nicknameShape('1ann')).toBe('start');
  expect(nicknameShape('ann lifts')).toBe('characters');
});
