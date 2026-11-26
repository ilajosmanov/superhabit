import { describe, expect, it } from 'vite-plus/test';

import { HISTORY, MONTH } from './__fixtures__/reports';
import { historySpokes, monthSpokes, radar } from './shape';

const monthOf = (month: string) => {
  const found = HISTORY.months.find((one) => one.month === month);
  if (!found) throw new Error(month);
  return found;
};

describe('monthSpokes', () => {
  it('gives every exercise with a best set a spoke, its level now and its level before', () => {
    const spokes = monthSpokes(MONTH);
    expect(spokes.map(({ exercise }) => exercise)).toEqual([
      'pushup',
      'plank',
      'situp',
      'squat',
      'lunge',
      'wall-sit',
    ]);
    const [pushup, plank] = spokes;
    expect(pushup?.now).toBeCloseTo(2.9);
    expect(pushup?.was).toBeCloseTo(2.4);
    expect(pushup).toMatchObject({ value: '19', tone: 'up' });
    expect(plank).toMatchObject({ value: '95s', tone: 'up' });
    expect(spokes.find(({ exercise }) => exercise === 'lunge')?.tone).toBe('down');
    expect(spokes.find(({ exercise }) => exercise === 'squat')?.tone).toBe('same');
  });

  it('keeps a corner for an exercise trained only in the 30 days before, marked not trained', () => {
    const [pushup, plank] = MONTH.exercises;
    if (!pushup || !plank) throw new Error('the month has no push-ups or plank');
    const spokes = monthSpokes({
      ...MONTH,
      exercises: [
        { ...pushup, best: null, days: [] },
        { ...plank, bestBefore: null },
        { ...plank, exercise: 'side-plank', best: null, bestBefore: null },
      ],
    });
    expect(spokes).toHaveLength(2);
    expect(spokes[0]).toMatchObject({ now: null, value: 'NOT TRAINED', tone: 'same' });
    expect(spokes[0]?.was).toBeCloseTo(2.4);
    expect(spokes[0]?.spoken).toBe('push-ups not trained, was level 2');
    expect(spokes[1]).toMatchObject({ was: 0, tone: 'up' });
  });

  it('holds a corner where it was when a smaller goal was reached every time', () => {
    const lunge = MONTH.exercises.find(({ exercise }) => exercise === 'lunge');
    if (!lunge) throw new Error('the month has no lunges');
    const easier = { ...lunge, best: 6, bestBefore: 7, missedGoals: 0, limitSet: null, tests: [] };
    const [held] = monthSpokes({ ...MONTH, exercises: [easier] });
    expect(held).toMatchObject({ value: '7', tone: 'same' });
    expect(held?.now).toBeCloseTo(held?.was ?? 0);
    const short = { ...easier, missedGoals: 2, limitSet: 6 };
    expect(monthSpokes({ ...MONTH, exercises: [short] })[0]).toMatchObject({
      value: '6',
      tone: 'down',
    });
  });

  it('holds a corner after a missed daily total: its tries stopped by choice', () => {
    const pushup = MONTH.exercises.find(({ exercise }) => exercise === 'pushup');
    if (!pushup) throw new Error('the month has no push-ups');
    const daily = {
      ...pushup,
      best: 40,
      bestBefore: 60,
      missedGoals: 1,
      limitSet: null,
      tests: [],
    };
    expect(monthSpokes({ ...MONTH, exercises: [daily] })[0]).toMatchObject({
      value: '60',
      tone: 'same',
    });
  });

  it('reads each exercise and its level out loud', () => {
    expect(monthSpokes(MONTH)[0]?.spoken).toBe('push-ups level 3, was 2');
  });
});

describe('historySpokes', () => {
  it('compares each exercise now with the month picked, new ones from the hub', () => {
    const spokes = historySpokes(monthOf('2026-11'), monthOf('2026-06'));
    expect(spokes).toHaveLength(6);
    expect(spokes.find(({ exercise }) => exercise === 'pushup')).toMatchObject({
      value: '8 → 19',
      tone: 'up',
      spoken: 'push-ups from 8 to 19',
    });
    expect(spokes.find(({ exercise }) => exercise === 'plank')?.value).toBe('30 → 95s');
    expect(spokes.find(({ exercise }) => exercise === 'lunge')).toMatchObject({
      value: 'NEW · 10',
      was: 0,
      tone: 'up',
    });
    expect(spokes.find(({ exercise }) => exercise === 'squat')?.tone).toBe('up');
  });

  it('keeps a corner for an exercise trained in the month picked but not now', () => {
    const november = monthOf('2026-11');
    const now = {
      ...november,
      exercises: november.exercises.filter((one) => one.exercise !== 'plank'),
    };
    const plank = historySpokes(now, monthOf('2026-06')).find(
      ({ exercise }) => exercise === 'plank',
    );
    expect(plank).toMatchObject({
      now: null,
      value: 'NOT TRAINED',
      tone: 'same',
      spoken: 'plank not trained, was 30 seconds',
    });
  });
});

describe('radar', () => {
  it('points the first spoke straight up, the top level at the rim and level 0 at the hub', () => {
    const drawn = radar(
      [
        { now: 5, was: 0 },
        { now: 5, was: 0 },
        { now: 5, was: 0 },
        { now: 5, was: 0 },
      ],
      { width: 200, height: 208, radius: 100 },
    );
    expect(drawn.rings).toHaveLength(5);
    expect(drawn.rings.at(-1)).toBe(100);
    expect(drawn.dots[0]?.[0]).toBeCloseTo(100);
    expect(drawn.dots[0]?.[1]).toBeCloseTo(0);
    expect(drawn.dots[1]?.[0]).toBeCloseTo(200);
    expect(drawn.was.split(' ')[0]).toBe('100.0,88.0');
  });

  it('drops the shape to the centre at a corner not trained, or skips that corner', () => {
    const spokes = [
      { now: 5, was: 5 },
      { now: null, was: 5 },
      { now: 5, was: 5 },
      { now: 5, was: 5 },
    ];
    const size = { width: 200, height: 208, radius: 100 };
    const centre = radar(spokes, size, 'centre');
    expect(centre.now.split(' ')).toEqual(['100.0,0.0', '100.0,100.0', '100.0,200.0', '0.0,100.0']);
    expect(centre.dots).toHaveLength(3);
    expect(centre.was.split(' ')[1]).toBe('200.0,100.0');
    const skip = radar(spokes, size, 'skip');
    expect(skip.now.split(' ')).toEqual(['100.0,0.0', '100.0,200.0', '0.0,100.0']);
    expect(skip.dots).toHaveLength(3);
  });
});
