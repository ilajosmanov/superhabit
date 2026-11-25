import { describe, expect, it } from 'vite-plus/test';

import { HISTORY, NEW_HISTORY } from './__fixtures__/reports';
import { held, rangeOf, reviewRows } from './history-view';

const month = (key: string) => {
  const found = HISTORY.months.find(({ month: one }) => one === key);
  if (!found) throw new Error(key);
  return found;
};

describe('rangeOf', () => {
  it('sums the days trained over the last 6 calendar months, a bar for each', () => {
    const range = rangeOf(HISTORY, '6 months', '2026-11');
    expect(range.bars.map(({ name, n }) => `${name} ${n}`)).toEqual([
      'JUN 8',
      'JUL 12',
      'AUG 16',
      'SEP 15',
      'OCT 9',
      'NOV 14',
    ]);
    expect(range.trainedDays).toBe(74);
    expect(range.span).toBe('JUN – NOV 2026');
    expect(range.length).toBe('IN 6 MONTHS');
  });

  it('starts at the first month the person trained when that is later than the range', () => {
    const range = rangeOf(NEW_HISTORY, '6 months', '2026-11');
    expect(range.bars.map(({ name, n }) => `${name} ${n}`)).toEqual(['NOV 4']);
    expect(range.span).toBe('NOV 2026');
    expect(range.length).toBe('IN 1 MONTH');
  });

  it('fills a month with no data with zero, and names both years when the range crosses one', () => {
    const range = rangeOf(HISTORY, 'Year', '2026-11');
    expect(range.bars).toHaveLength(12);
    expect(range.bars[2]).toMatchObject({ name: 'FEB', n: 0 });
    expect(range.trainedDays).toBe(96);
    expect(range.span).toBe('DEC 2025 – NOV 2026');
  });

  it('counts every month for All but draws only the latest 12', () => {
    const older = {
      ...HISTORY,
      months: [{ ...month('2026-06'), month: '2025-06' }, ...HISTORY.months],
    };
    const range = rangeOf(older, 'All', '2026-11');
    expect(range.bars).toHaveLength(12);
    expect(range.bars[0]?.name).toBe('DEC');
    expect(range.trainedDays).toBe(104);
    expect(range.length).toBe('IN 18 MONTHS');
  });

  it('adds up the reps, time held and workouts in the range', () => {
    expect(rangeOf(HISTORY, '3 months', '2026-11').totals).toEqual({
      reps: (15 + 9 + 14) * 70,
      heldSeconds: (15 + 9 + 14) * 95,
      workouts: 15 + 9 + 14 + 3,
    });
  });

  it('compares the latest month with data against the first trained month of the range', () => {
    const six = rangeOf(HISTORY, '6 months', '2026-12');
    expect(six.now?.month).toBe('2026-11');
    expect(six.before?.month).toBe('2026-07');
    expect(rangeOf(HISTORY, 'Year', '2026-11').before?.month).toBe('2025-12');
    expect(rangeOf(NEW_HISTORY, '6 months', '2026-11').before).toBeUndefined();
  });

  it('shows how each best set moved from its first month in the range to its latest', () => {
    const moves = rangeOf(HISTORY, '6 months', '2026-11').moves;
    const of = (exercise: string) => moves.find((one) => one.exercise === exercise);
    expect(of('pushup')).toMatchObject({ from: 8, to: 19, gain: '× 2.4', tone: 'up' });
    expect(of('situp')).toMatchObject({ from: 10, to: 15, gain: '× 1.5' });
    expect(of('lunge')).toMatchObject({ from: 8, to: 10, gain: '+ 2' });
    expect(of('wall-sit')).toMatchObject({ from: 40, to: 45, gain: '+ 5' });
    expect(
      rangeOf(HISTORY, '3 months', '2026-11').moves.find((one) => one.exercise === 'lunge'),
    ).toMatchObject({ from: 10, to: 10, gain: 'SAME', tone: 'same' });
    const dropped = rangeOf(HISTORY, 'Year', '2026-11');
    expect(dropped.moves.find((one) => one.exercise === 'pushup')?.points[0]).toEqual({
      at: 0,
      best: 6,
    });
  });

  it('says a drop as minus', () => {
    const last = month('2026-11');
    const fell = {
      ...HISTORY,
      months: [
        ...HISTORY.months.slice(0, -1),
        { ...last, exercises: [{ exercise: 'squat' as const, unit: 'reps' as const, best: 20 }] },
      ],
    };
    expect(
      rangeOf(fell, '3 months', '2026-11').moves.find((one) => one.exercise === 'squat'),
    ).toMatchObject({ gain: '− 5', tone: 'down' });
  });
});

describe('held', () => {
  it('writes time held in hours and minutes', () => {
    expect(held(11_520)).toBe('3h 12m');
    expect(held(720)).toBe('12m');
    expect(held(45)).toBe('45s');
  });
});

describe('reviewRows', () => {
  it('lists the reviews newest first under the month they were written in', () => {
    expect(reviewRows(HISTORY).map(({ id, month: name }) => `${id} ${name}`)).toEqual([
      'r-nov NOVEMBER',
      'r-oct OCTOBER',
      'r-sep SEPTEMBER',
    ]);
  });
});
