import { describe, expect, it } from 'vite-plus/test';
import {
  addPart,
  enterLadder,
  fromChallenge,
  fromShape,
  growthBars,
  ladderTable,
  partPlacement,
  phoneWay,
  remove,
  restOnDay,
  restOnWeekday,
  restWeekdays,
  ribbon,
  setDays,
  setGoal,
  setGrowth,
  setLadder,
  setTest,
  summary,
  toChallenge,
  type Draft,
} from './builder';
import { EXERCISES } from '@/exercises/registry';
import { defineChallenge, sessionOn, validateChallenge, type Parts } from '@/workout/plan/plan';
const at = { part: 0, step: 0 };
const draft = (parts: Parts): Draft =>
  fromChallenge(
    defineChallenge({ name: 'Mine', days: 7, restartOnMiss: false, dailyTotal: false, parts }),
  );
const valid = (d: Draft) => expect(validateChallenge(toChallenge(d))).toEqual([]);

describe('calendar and day-by-day previews', () => {
  it('maps Monday–Sunday chips from a Wednesday start and preserves columns across short and longer calendars', () => {
    const start = '2026-11-11'; // Wednesday
    let d = setDays(fromShape('one'), 10);
    d = restOnWeekday(restOnWeekday(d, 0, start, true), 6, start, true);
    expect(d.schedule).toEqual([
      'training',
      'training',
      'training',
      'training',
      'rest',
      'rest',
      'training',
      'training',
      'training',
      'training',
    ]);
    expect(restWeekdays(d, start)).toEqual([true, false, false, false, false, false, true]);
    d = setDays(d, 3);
    expect(d.schedule).toBeUndefined();
    expect(restWeekdays(d, start)).toEqual([true, false, false, false, false, false, true]);
    d = setDays(d, 16);
    expect(d.schedule?.map((day, i) => (day === 'rest' ? i + 1 : 0)).filter(Boolean)).toEqual([
      5, 6, 12, 13,
    ]);
    d = restOnWeekday(d, 0, start, false);
    expect(restWeekdays(d, start)).toEqual([false, false, false, false, false, false, true]);
    expect(toChallenge(d)).not.toHaveProperty('week');
    valid(d);
  });

  it('rests a single tapped day, keeps it through a weekday tap elsewhere, and refuses resting the last training day', () => {
    const start = '2026-11-11';
    let d = restOnDay(setDays(fromShape('one'), 14), 3, true);
    expect(d.schedule?.flatMap((day, i) => (day === 'rest' ? [i] : []))).toEqual([3]);
    // Saturday's column is mixed now (day 3 rests, day 10 trains), so its chip stays off.
    expect(restWeekdays(d, start)[5]).toBe(false);
    d = restOnWeekday(d, 0, start, true);
    expect(d.schedule?.flatMap((day, i) => (day === 'rest' ? [i] : []))).toEqual([3, 5, 12]);
    expect(restOnDay(restOnWeekday(d, 0, start, false), 3, false).schedule).toBeUndefined();
    expect(restOnDay(d, 14, true)).toBe(d);
    const two = restOnDay(setDays(fromShape('one'), 2), 0, true);
    expect(restOnDay(two, 1, true)).toBe(two);
    valid(d);
  });

  it('refuses removal of the final training day and shrinking to no training days', () => {
    const start = '2026-11-11';
    const d = setDays(fromShape('one'), 1);
    expect(restOnWeekday(d, 2, start, true)).toBe(d);
    const resting = restOnWeekday(setDays(d, 2), 2, start, true);
    expect(setDays(resting, 1)).toBe(resting);
    for (const days of [0, 366, 2.5, NaN, Infinity]) expect(setDays(d, days)).toBe(d);
    expect(setDays(d, 365).days).toBe(365);
  });

  it('grows across training days and tests on the final training day before closing recovery', () => {
    let d = setDays(fromShape('one'), 7);
    d = setGoal(d, at, { type: 'reps', n: 10 });
    d = setGrowth(d, at, 30);
    d = setTest(d, at, true);
    d = restOnWeekday(restOnWeekday(d, 6, '2026-11-09', true), 5, '2026-11-09', true);
    expect(growthBars(d, at)).toEqual([10, 17, 23, 30, 'max', 'rest', 'rest']);
    expect(growthBars(setTest(d, at, false), at)).toEqual([10, 15, 20, 25, 30, 'rest', 'rest']);
    expect(growthBars(setGrowth(d, at, null), at)).toEqual([10, 10, 10, 10, 'max', 'rest', 'rest']);
    expect(setDays(d, 2)).toBe(d);
    const growthOnly = setTest(d, at, false);
    expect(setDays(growthOnly, 1)).toBe(growthOnly);
  });

  it('refuses calendar edits that leave too few training days for growth or a test', () => {
    const start = '2026-11-09';
    const growth = setGrowth(setDays(fromShape('one'), 2), at, 40);
    expect(restOnWeekday(growth, 0, start, true)).toBe(growth);
    expect(setGrowth(growth, at, 0)).toBe(growth);
    const test = setTest(setDays(fromShape('one'), 2), at, true);
    expect(setDays(test, 1)).toBe(test);
    expect(restOnWeekday(test, 1, start, true)).toBe(test);
    const max = setGoal(fromShape('one'), at, { type: 'max' });
    expect(growthBars(setGrowth(max, at, 30), at)).toEqual(Array(21).fill('max'));
  });

  it('previews an imported calendar beginning on recovery without trying to run its first day', () => {
    const d = fromChallenge(
      defineChallenge({
        name: 'Recovery first',
        days: 3,
        restartOnMiss: false,
        dailyTotal: false,
        schedule: ['rest', 'training', 'training'],
        parts: [
          {
            ladder: { shape: 'down', top: 2 },
            steps: [{ exercise: 'pushup', goal: { type: 'reps', n: 10, last: 20 } }],
          },
        ],
      }),
    );
    expect(ladderTable(d, 0)).toEqual([[10, 10]]);
    expect(growthBars(d, at)).toEqual(['rest', 10, 20]);
    expect(ladderTable(setLadder(d, 0, { shape: 'up', top: 3 }), 0)).toEqual([[10, 10, 10]]);
    valid(d);
  });

  it('renders moves across part boundaries, holds and descending ladder values through the plan resolver', () => {
    const d = addPart(addPart(fromShape('one'), 'one', ['plank']), 'one', ['squat']);
    expect(summary(d)).toEqual({ sets: 3, moves: 1 });
    expect(partPlacement(d, 0)).toBe(EXERCISES.pushup.placement);
    expect([0, 1, 2].map((p) => phoneWay(d, p))).toEqual(['SIDEWAYS', 'SIDEWAYS', 'UPRIGHT']);
    const circuit = fromShape('circuit');
    expect(phoneWay(circuit, 0)).toBe('MOVES EVERY ROUND');
    expect(phoneWay(enterLadder(circuit, 0), 0)).toBe('MOVES EVERY RUNG');
    expect(() => partPlacement(d, 10)).toThrow('part is outside');
    const ladder = setLadder(addPart(d, 'one', ['plank']), 3, { shape: 'down', top: 3 });
    expect(ladderTable(ladder, 3)).toEqual([[30, 20, 10]]);
    expect(growthBars(ladder, { part: 3, step: 0 })).toEqual(Array(21).fill(30));
    expect(ladderTable(d, 0)).toEqual([]);
    expect(growthBars(fromShape('sets'), { part: 0, step: 1 })).toEqual([]);
    const max = setGoal(ladder, { part: 3, step: 0 }, { type: 'max' });
    expect(ladderTable(max, 3)).toEqual([['max', 'max', 'max']]);
    expect(sessionOn(toChallenge(ladder), 1)).toHaveLength(6);
  });

  it('imports standalone recovery parts and keeps the phone where the preceding exercise left it', () => {
    const d = draft([
      { rounds: 1, steps: [{ exercise: 'pushup', goal: { type: 'reps', n: 10 } }] },
      { rounds: 1, steps: [{ exercise: 'rest', goal: { type: 'seconds', n: 30 } }] },
      { rounds: 1, steps: [{ exercise: 'squat', goal: { type: 'reps', n: 20 } }] },
    ]);
    expect(partPlacement(d, 1)).toBe(EXERCISES.pushup.placement);
    expect(ribbon(d).map((item) => item.kind)).toEqual(['set', 'rest', 'move', 'set']);
    expect(fromChallenge(toChallenge(d))).toEqual(d);
    expect(remove(d, { part: 1, step: 0 }).parts).toHaveLength(2);
  });
});

it('saves an everyday plan after clearing recovery or choosing a weekday outside a short calendar', () => {
  const start = '2026-11-09'; // Monday
  const original = fromShape('one');
  const cleared = restOnWeekday(restOnWeekday(original, 6, start, true), 6, start, false);
  const short = restOnWeekday(setDays(original, 3), 6, start, true);
  const shrunk = setDays(restOnWeekday(original, 6, start, true), 3);
  const imported = fromChallenge({
    ...toChallenge(original),
    schedule: Array(21).fill('training'),
  });
  for (const d of [cleared, short, shrunk, imported]) {
    expect(d.schedule).toBeUndefined();
    expect(toChallenge(d).schedule).toBeUndefined();
    valid(d);
  }
  for (const d of [short, shrunk]) {
    expect(restWeekdays(d, start)[6]).toBe(true);
    expect(setDays(d, 7).schedule).toEqual([
      'training',
      'training',
      'training',
      'training',
      'training',
      'training',
      'rest',
    ]);
  }
});
