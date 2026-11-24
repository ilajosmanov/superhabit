import { describe, expect, it } from 'vite-plus/test';

import { MONTH } from './__fixtures__/reports';
import {
  calendarOf,
  daysChange,
  daysSentence,
  dayLine,
  headlineOf,
  missedRows,
  notEnoughLine,
  plainNote,
} from './month-view';

const numbers = (exercise: string) => {
  const found = MONTH.exercises.find((one) => one.exercise === exercise);
  if (!found) throw new Error(exercise);
  return found;
};

describe('calendarOf', () => {
  it('lays the 30 days out Monday to Sunday, a row per week, the days outside left empty', () => {
    const rows = calendarOf({
      from: '2026-10-25',
      to: '2026-11-23',
      trainedOn: ['2026-10-26', '2026-11-20'],
    });
    expect(rows).toHaveLength(6);
    expect(rows.every((row) => row.length === 7)).toBe(true);
    expect(rows[0]).toEqual([
      null,
      null,
      null,
      null,
      null,
      null,
      { day: '2026-10-25', trained: false, last: false },
    ]);
    expect(rows[1]?.[0]).toEqual({ day: '2026-10-26', trained: true, last: false });
    expect(rows[4]?.[4]).toEqual({ day: '2026-11-20', trained: true, last: false });
    expect(rows[5]).toEqual([
      { day: '2026-11-23', trained: false, last: true },
      null,
      null,
      null,
      null,
      null,
      null,
    ]);
    expect(rows.flat().filter(Boolean)).toHaveLength(30);
  });

  it('needs no empty row when the window starts on a Monday and ends on a Sunday', () => {
    const rows = calendarOf({ from: '2026-11-02', to: '2026-11-29', trainedOn: [] });
    expect(rows).toHaveLength(4);
    expect(rows.flat().every(Boolean)).toBe(true);
  });
});

describe('daysChange', () => {
  it('says how the days trained moved against the 30 days before', () => {
    expect(daysChange(14, 9)).toEqual({
      text: '▲ 5 MORE THAN BEFORE',
      tone: 'up',
      spoken: '5 more than the 30 days before',
    });
    expect(daysChange(7, 9)).toMatchObject({ text: '▼ 2 FEWER THAN BEFORE', tone: 'down' });
    expect(daysChange(9, 9)).toMatchObject({ text: 'SAME AS BEFORE', tone: 'same' });
  });

  it('says nothing when there was no training before', () => {
    expect(daysChange(5, 0)).toBeNull();
  });
});

describe('daysSentence', () => {
  it('puts the change in days in a plain sentence, with the right plural', () => {
    expect(daysSentence(14, 9)).toBe('5 more days than the 30 days before.');
    expect(daysSentence(10, 9)).toBe('1 more day than the 30 days before.');
    expect(daysSentence(7, 9)).toBe('2 fewer days than the 30 days before.');
    expect(daysSentence(9, 9)).toBe('As many days as the 30 days before.');
    expect(daysSentence(4, 0)).toBe('No training in the 30 days before.');
  });
});

describe('headlineOf', () => {
  it('shows the best set against the best before for a best chart', () => {
    expect(headlineOf(numbers('pushup'), 'best')).toEqual({
      n: 19,
      label: 'BEST SET',
      change: { text: '▲ 5 · WAS 14', tone: 'up', spoken: 'up 5, was 14' },
    });
    expect(headlineOf(numbers('plank'), 'best').label).toBe('SEC LONGEST HOLD');
  });

  it('marks a best with nothing before as new, and an equal one as the same', () => {
    const squat = numbers('squat');
    expect(headlineOf({ ...squat, bestBefore: null }, 'best').change).toMatchObject({
      text: 'NEW',
      tone: 'up',
    });
    expect(headlineOf(squat, 'none').change).toMatchObject({
      text: 'SAME AS BEFORE',
      tone: 'same',
    });
  });

  it('reads a smaller best as the same when every goal was met, and as down after a short set', () => {
    const easier = { ...numbers('lunge'), best: 6, bestBefore: 7, missedGoals: 0, limitSet: null };
    expect(headlineOf(easier, 'best')).toEqual({
      n: 6,
      label: 'BEST SET',
      change: { text: 'ALL GOALS MET · WAS 7', tone: 'same', spoken: 'every goal met, was 7' },
    });
    expect(headlineOf({ ...easier, missedGoals: 1, limitSet: 6 }, 'best').change).toMatchObject({
      text: '▼ 1 · WAS 7',
      tone: 'down',
    });
  });

  it('holds the mark after a missed daily total, without calling every goal met', () => {
    const daily = {
      ...numbers('pushup'),
      best: 40,
      bestBefore: 60,
      missedGoals: 1,
      limitSet: null,
    };
    expect(headlineOf(daily, 'best').change).toEqual({
      text: 'WAS 60',
      tone: 'same',
      spoken: 'was 60',
    });
  });

  it('counts the goals that stopped short for a missed chart', () => {
    expect(headlineOf({ ...numbers('lunge'), sets: 30 }, 'missed')).toEqual({
      n: 8,
      label: 'OF 21 TIMES',
      change: { text: 'STOPPED SHORT', tone: 'down', spoken: 'stopped short' },
    });
  });

  it('shows the total against the total before for a total chart, and when no best was set', () => {
    expect(headlineOf(numbers('wall-sit'), 'total')).toEqual({
      n: 420,
      label: 'SEC IN ALL',
      change: { text: '▼ 190 · WAS 610', tone: 'down', spoken: 'down 190, was 610' },
    });
    expect(headlineOf({ ...numbers('squat'), best: null }, 'none')).toEqual({
      n: 700,
      label: 'REPS IN ALL',
      change: { text: '▲ 50 · WAS 650', tone: 'up', spoken: 'up 50, was 650' },
    });
  });
});

describe('missedRows', () => {
  it('draws each set position of the latest days as reached or short', () => {
    const { days, rows } = missedRows(numbers('lunge'));
    expect(days.map(({ day }) => day)).toEqual([
      '2026-10-27',
      '2026-10-29',
      '2026-11-03',
      '2026-11-09',
      '2026-11-12',
      '2026-11-17',
      '2026-11-19',
    ]);
    expect(rows.map(({ label }) => label)).toEqual(['SET 1', 'SET 2', 'SET 3']);
    expect(rows[0]?.cells.every((cell) => cell === 'reached')).toBe(true);
    expect(rows[1]?.cells).toEqual([
      'reached',
      'reached',
      'reached',
      'short',
      'reached',
      'short',
      'reached',
    ]);
    expect(rows[2]?.cells.filter((cell) => cell === 'short')).toHaveLength(6);
  });

  it('keeps the latest 8 days and leaves a set a day did not have empty', () => {
    const many = Array.from({ length: 10 }, (_, i) => ({
      day: `2026-11-${String(i + 10)}`,
      best: 10,
      reached: i === 9 ? [false] : [true, true],
    }));
    const { days, rows } = missedRows({ ...numbers('lunge'), days: many });
    expect(days).toHaveLength(8);
    expect(days[0]?.day).toBe('2026-11-12');
    expect(rows[0]?.cells.at(-1)).toBe('short');
    expect(rows[1]?.cells).toEqual([...Array.from({ length: 7 }, () => 'reached'), null]);
  });
});

describe('dayLine', () => {
  const on = (
    exercise: string,
    reached: boolean[],
    { best = 8, test }: { best?: number; test?: number } = {},
  ) => ({
    ...numbers(exercise),
    tests: test === undefined ? [] : [{ day: '2026-11-22', amount: test }],
    days: [{ day: '2026-11-22', best, reached }],
  });
  const lineOn = (of: ReturnType<typeof numbers>, chart: 'best' | 'missed', day: string) => {
    const found = of.days.find((one) => one.day === day);
    if (!found) throw new Error(day);
    return dayLine(of, chart, found);
  };

  it("puts a bar's best set first, then how many goals it reached", () => {
    expect(lineOn(numbers('pushup'), 'best', '2026-10-27')).toBe(
      'TUE 27 OCT · BEST SET 13 · ALL 3 GOALS REACHED',
    );
    expect(lineOn(numbers('lunge'), 'best', '2026-11-12')).toBe(
      'THU 12 NOV · BEST SET 10 · 2 OF 3 GOALS REACHED',
    );
    expect(lineOn(numbers('plank'), 'best', '2026-10-27')).toBe(
      'TUE 27 OCT · LONGEST HOLD 60 SEC · ALL 3 GOALS REACHED',
    );
    expect(lineOn(on('squat', [false]), 'best', '2026-11-22')).toBe(
      'SUN 22 NOV · BEST SET 8 · STOPPED SHORT OF THE GOAL',
    );
  });

  it('calls a day of tests a test, with what the test reached', () => {
    expect(lineOn(on('pushup', [], { best: 19, test: 19 }), 'best', '2026-11-22')).toBe(
      'SUN 22 NOV · TEST · AS MANY AS YOU CAN: 19',
    );
    expect(lineOn(numbers('pushup'), 'best', '2026-11-20')).toBe(
      'FRI 20 NOV · TEST · AS MANY AS YOU CAN: 19 · ALL 3 GOALS REACHED',
    );
    expect(lineOn(on('pushup', [true], { test: 6 }), 'missed', '2026-11-22')).toBe(
      'SUN 22 NOV · TEST · AS MANY AS YOU CAN: 6 · GOAL REACHED · BEST SET 8',
    );
    expect(lineOn(on('plank', [], { test: 8 }), 'missed', '2026-11-22')).toBe(
      'SUN 22 NOV · TEST · AS LONG AS YOU CAN: 8 SEC',
    );
  });

  it('names the sets of a column that reached the goal and those that stopped short', () => {
    expect(lineOn(numbers('lunge'), 'missed', '2026-11-17')).toBe(
      'TUE 17 NOV · SET 1 REACHED, SETS 2 AND 3 STOPPED SHORT · BEST SET 9',
    );
    expect(lineOn(numbers('situp'), 'missed', '2026-10-30')).toBe(
      'FRI 30 OCT · ALL 3 SETS REACHED · BEST SET 15',
    );
    expect(lineOn(on('wall-sit', [false, false, false]), 'missed', '2026-11-22')).toBe(
      'SUN 22 NOV · ALL 3 SETS STOPPED SHORT · LONGEST HOLD 8 SEC',
    );
    expect(lineOn(on('lunge', [true, true, false, true]), 'missed', '2026-11-22')).toBe(
      'SUN 22 NOV · SETS 1, 2 AND 4 REACHED, SET 3 STOPPED SHORT · BEST SET 8',
    );
    expect(lineOn(on('lunge', [true]), 'missed', '2026-11-22')).toBe(
      'SUN 22 NOV · GOAL REACHED · BEST SET 8',
    );
    expect(lineOn(on('lunge', [false]), 'missed', '2026-11-22')).toBe(
      'SUN 22 NOV · STOPPED SHORT OF THE GOAL · BEST SET 8',
    );
  });
});

describe('plainNote', () => {
  it('says how many goals stopped short, or that none did', () => {
    expect(plainNote(numbers('squat'))).toBe('Reached the goal every time');
    expect(plainNote({ ...numbers('situp'), sets: 30 })).toBe('2 of 18 times stopped short');
  });
});

describe('notEnoughLine', () => {
  it('says how many more days the month needs, with the right plural', () => {
    expect(notEnoughLine(0)).toBe(
      'Train on 3 days and your month shows up here: what moved, and what to do next.',
    );
    expect(notEnoughLine(1)).toBe(
      'Train on 2 more days and your month shows up here: what moved, and what to do next.',
    );
    expect(notEnoughLine(2)).toBe(
      'Train on 1 more day and your month shows up here: what moved, and what to do next.',
    );
  });
});
