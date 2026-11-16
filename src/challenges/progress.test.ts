import { readSets } from '@/workout/plan/logged-set';
import { describe, expect, it } from 'vite-plus/test';

import { counting, runCalendar, type ProgressInput } from './progress';
import { MAX, reps, seconds } from '@/workout/plan/plan';

import { input, set, workout, editedGrowth } from './__fixtures__/progress';

const daily: ProgressInput = { ...input, version: { ...input.version, dailyTotal: true } };

// Unsorted input deliberately: neither table reads nor caller order determine the shown try.
const circuit: ProgressInput = {
  ...input,
  version: {
    ...input.version,
    parts: [
      {
        steps: [
          { exercise: 'pushup', goal: reps(10) },
          { exercise: 'rest', goal: seconds(20) },
          { exercise: 'plank', goal: seconds(30) },
        ],
        rounds: 1,
      },
    ],
  },
  workouts: [workout('partial', 30), workout('full', 20), workout('earlier-full', 10)],
  sets: readSets([
    set('partial', 5, { goal: reps(10) }),
    set('full', 10, { goal: reps(10) }),
    set('full', 0, { planStep: 2, exercise: 'plank', goal: seconds(30), heldMs: 30_000 }),
    set('earlier-full', 15, { goal: reps(10) }),
    set('earlier-full', 0, { planStep: 2, exercise: 'plank', goal: seconds(30), heldMs: 40_000 }),
  ]),
};

describe('recorded day results', () => {
  it('adds 250 + 250 toward 500, then caps extra reps at one complete day', () => {
    const first = { ...daily, workouts: [workout('a', 1)], sets: readSets([set('a', 250)]) };
    expect(runCalendar(first, '2026-11-01').days[0].result).toMatchObject({
      done: false,
      share: 0.5,
      shown: { id: 'a' },
    });
    const both = {
      ...first,
      workouts: [...first.workouts, workout('b', 2)],
      sets: readSets([...Array.from(first.sets.values()).flat(), set('b', 250)]),
    };
    expect(runCalendar(both, '2026-11-01').days[0].result).toMatchObject({
      done: true,
      share: 1,
      shown: { id: 'b' },
      // The page plays every try's sets: they all counted.
      sets: [{ workoutId: 'a' }, { workoutId: 'b' }],
    });
    expect(
      runCalendar({ ...both, sets: readSets([set('a', 750), set('b', 250)]) }, '2026-11-01').days[0]
        .result.share,
    ).toBe(1);
  });

  it('ignores free logs, other runs, open workouts, other dates and unrelated sets', () => {
    const data: ProgressInput = {
      ...daily,
      workouts: [
        workout('mine', 1),
        workout('free', 2, { runId: null, versionId: null }),
        workout('other', 3, { runId: 'other-run' }),
        workout('open', 4, { status: 'open' }),
        workout('tomorrow', 5, { day: '2026-11-02' }),
      ],
      sets: readSets([
        set('mine', 100),
        set('free', 500),
        set('other', 500),
        set('open', 500),
        set('tomorrow', 500),
        set('unknown-workout', 500),
        set('mine', 500, { planStep: 99 }),
        set('mine', 500, { exercise: 'squat' }),
      ]),
    };
    expect(runCalendar(data, '2026-11-01').days[0].result).toMatchObject({
      done: false,
      share: 0.2,
      shown: { id: 'mine' },
    });
  });

  it('adds hold milliseconds before comparing with a seconds target', () => {
    const data: ProgressInput = {
      ...daily,
      version: {
        ...daily.version,
        parts: [
          {
            steps: [{ exercise: 'plank', goal: seconds(30) }],
            rounds: 1,
          },
        ],
      },
      workouts: [workout('a', 1), workout('b', 2)],
      sets: readSets([
        set('a', 0, { exercise: 'plank', goal: seconds(30), heldMs: 15_000 }),
        set('b', 0, { exercise: 'plank', goal: seconds(30), heldMs: 15_000 }),
      ]),
    };
    expect(
      runCalendar({ ...data, workouts: [workout('a', 1)] }, '2026-11-01').days[0].result,
    ).toMatchObject({
      done: false,
      share: 0.5,
    });
    expect(runCalendar(data, '2026-11-01').days[0].result).toMatchObject({ done: true, share: 1 });
  });

  it('shows the latest completed try despite a later partial redo', () => {
    const day = runCalendar(circuit, '2026-11-01').days[0].result;
    expect(day).toMatchObject({ done: true, share: 1, shown: { id: 'full' } });
    // Its sets alone: the page plays the try it shows.
    expect(new Set(day.sets.map(({ workoutId }) => workoutId))).toEqual(new Set(['full']));
  });

  it('matches repeated exercises by planStep, including rest gaps', () => {
    const data: ProgressInput = {
      ...input,
      version: {
        ...input.version,
        parts: [
          {
            steps: [
              { exercise: 'pushup', goal: reps(10) },
              { exercise: 'rest', goal: seconds(20) },
              { exercise: 'pushup', goal: reps(40) },
            ],
            rounds: 1,
          },
        ],
      },
      workouts: [workout('a', 1)],
      sets: readSets([set('a', 10, { planStep: 2, goal: reps(40) })]),
    };
    expect(runCalendar(data, '2026-11-01').days[0].result).toMatchObject({
      done: false,
      share: 0.125,
    });
  });

  it('shows the latest partial, not the best, and never combines circuit tries', () => {
    const data: ProgressInput = {
      ...circuit,
      workouts: [workout('older', 10), workout('latest', 20)],
      sets: readSets([
        set('older', 10, { goal: reps(10) }),
        set('older', 0, { planStep: 2, exercise: 'plank', goal: seconds(30), heldMs: 15_000 }),
        set('latest', 0, { planStep: 2, exercise: 'plank', goal: seconds(30), heldMs: 30_000 }),
      ]),
    };
    expect(runCalendar(data, '2026-11-01').days[0].result).toMatchObject({
      done: false,
      share: 0.5,
      shown: { id: 'latest' },
    });
    expect(
      runCalendar({ ...data, workouts: [workout('open', 30, { status: 'open' })] }, '2026-11-01')
        .days[0].result,
    ).toEqual({ done: false, share: 0, shown: null, sets: [] });
  });

  it('counts a saved MAX hold with a positive fraction of a second', () => {
    const data: ProgressInput = {
      ...input,
      version: {
        ...input.version,
        parts: [
          {
            steps: [{ exercise: 'plank', goal: MAX }],
            rounds: 1,
          },
        ],
      },
      workouts: [workout('a', 1)],
      sets: readSets([set('a', 0, { exercise: 'plank', goal: MAX, heldMs: 500 })]),
    };
    expect(runCalendar(data, '2026-11-01').days[0].result.done).toBe(true);
    expect(runCalendar({ ...data, sets: readSets([]) }, '2026-11-01').days[0].result.done).toBe(
      false,
    );
  });

  it('keeps a workout against its recorded version and preserves a completed daily total after an edit', () => {
    const data: ProgressInput = {
      ...input,
      version: {
        ...input.version,
        id: 'v2',
        parts: [
          {
            steps: [{ exercise: 'pushup', goal: reps(1000) }],
            rounds: 1,
          },
        ],
      },
      versions: [input.version],
      workouts: [workout('old', new Date(2026, 10, 1, 8).getTime())],
      sets: readSets([set('old', 500)]),
    };
    expect(runCalendar(data, '2026-11-01').days[0].result).toMatchObject({
      done: true,
      share: 1,
      shown: { id: 'old' },
    });
    const total: ProgressInput = {
      ...data,
      version: { ...data.version, dailyTotal: true },
      versions: [daily.version],
    };
    expect(runCalendar(total, '2026-11-01').days[0].result.done).toBe(true);
    expect(
      runCalendar(
        {
          ...total,
          workouts: [
            ...total.workouts,
            workout('new', new Date(2026, 10, 1, 18).getTime(), { versionId: 'v2' }),
          ],
          sets: readSets([
            ...Array.from(total.sets.values()).flat(),
            set('new', 100, { goal: reps(1000) }),
          ]),
        },
        '2026-11-01',
      ).days[0].result,
    ).toMatchObject({ done: true, share: 1, shown: { id: 'new' } });
  });

  it('breaks equal start-time ties by workout id so input order cannot change the card', () => {
    const data: ProgressInput = {
      ...input,
      workouts: [workout('b', 1), workout('a', 1)],
      sets: readSets([set('a', 400), set('b', 100)]),
    };
    expect(runCalendar(data, '2026-11-01').days[0].result).toMatchObject({
      share: 0.2,
      shown: { id: 'b' },
    });
  });
});

describe('counting an open try as if it were Done', () => {
  const day = '2026-11-01';
  const tries = (base: ProgressInput, earlier: number, now: number) => ({
    ...base,
    workouts: [workout('earlier', 1), workout('now', 2, { status: 'open' })],
    sets: readSets([set('earlier', earlier), set('now', now)]),
  });

  it('adds it to a daily total: 250 saved and 250 now make 500 of 500', () => {
    expect(runCalendar(counting(tries(daily, 250, 250), 'now'), day).days[0].result).toMatchObject({
      done: true,
      share: 1,
    });
  });

  it('shows it as the latest partial try: 400 of 500 earlier, 100 now shows 20%', () => {
    expect(runCalendar(counting(tries(input, 400, 100), 'now'), day).days[0].result).toMatchObject({
      done: false,
      share: 0.2,
      shown: { id: 'now' },
    });
  });

  it('keeps a day an earlier try completed', () => {
    expect(runCalendar(counting(tries(input, 500, 100), 'now'), day).days[0].result).toMatchObject({
      done: true,
      share: 1,
      shown: { id: 'earlier' },
    });
  });
});

it.each([false, true])(
  'scores historical growing targets on their own training day (daily total: %s)',
  (dailyTotal) => {
    const data: ProgressInput = {
      ...input,
      version: {
        ...input.version,
        days: 5,
        dailyTotal,
        restartOnMiss: false,
        schedule: ['training', 'rest', 'training', 'rest', 'training'],
        parts: [
          { rounds: 1, steps: [{ exercise: 'pushup', goal: { type: 'reps', n: 10, last: 30 } }] },
        ],
      },
      workouts: [
        workout('first', 1),
        workout('middle', 2, { day: '2026-11-03' }),
        workout('last', 3, { day: '2026-11-05' }),
      ],
      sets: readSets([
        set('first', 10, { goal: reps(10) }),
        set('middle', 10, { goal: reps(20) }),
        set('last', 15, { goal: reps(30) }),
      ]),
    };
    expect(runCalendar(data, '2026-11-05').days.map(({ result }) => result.share)).toEqual([
      1, 0, 0.5, 0, 0.5,
    ]);
    expect(runCalendar(data, '2026-11-03').days[2].result).toMatchObject({
      share: 0.5,
      done: false,
    });
    expect(runCalendar(data, '2026-11-01').days[0].result).toMatchObject({ share: 1, done: true });
  },
);

it('restarts a growing goal after a missed training day, retaining the earlier days targets', () => {
  const data: ProgressInput = {
    ...input,
    version: {
      ...input.version,
      parts: [
        { rounds: 1, steps: [{ exercise: 'pushup', goal: { type: 'reps', n: 10, last: 30 } }] },
      ],
    },
    workouts: [
      workout('first', 1),
      workout('restart', 2, { day: '2026-11-03' }),
      workout('next', 3, { day: '2026-11-04' }),
    ],
    sets: readSets([
      set('first', 10, { goal: reps(10) }),
      set('restart', 10, { goal: reps(10) }),
      set('next', 10, { goal: reps(20) }),
    ]),
  };
  expect(
    runCalendar(data, '2026-11-04').days.map(({ number, result }) => [number, result.share]),
  ).toEqual([
    [1, 1],
    [2, 0],
    [1, 1],
    [2, 0.5],
  ]);
  expect(runCalendar(data, '2026-11-04').days[3].result).toMatchObject({ share: 0.5 });
});

it('keeps logged growing targets after an edit removes restarts and renumbers a past try beyond its version', () => {
  const old = editedGrowth.versions[0];
  expect(
    runCalendar({ ...editedGrowth, version: old }, '2026-11-12').days.map((d) => d.number),
  ).toEqual([1, 2, 1, 2]);
  expect(
    runCalendar(editedGrowth, '2026-11-13').days.map(({ number, result }) => [
      number,
      result.share,
    ]),
  ).toEqual([
    [1, 1],
    [2, 0],
    [3, 1],
    [4, 0.5],
    [5, 0],
  ]);
});

it.each([false, true])(
  'scores every same-day try with logged goals when its old calendar calls that date rest (daily total: %s)',
  (dailyTotal) => {
    const old: ProgressInput['version'] = {
      ...input.version,
      dailyTotal,
      schedule: ['training', 'rest', 'training'],
    };
    const data: ProgressInput = {
      ...input,
      version: { ...input.version, id: 'v2', dailyTotal, restartOnMiss: false },
      versions: [old],
      workouts: [
        workout('old', 1, { day: '2026-11-02' }),
        workout('new', 2, { day: '2026-11-02', versionId: 'v2' }),
      ],
      sets: readSets([set('old', 10, { goal: reps(10) }), set('new', 5, { goal: reps(30) })]),
    };
    expect(runCalendar(data, '2026-11-02').days[1].result).toMatchObject({
      done: true,
      share: 1,
      shown: { id: dailyTotal ? 'new' : 'old' },
    });
  },
);

it.each([
  ['daily total turned off', true, false, 60, 40, 100, 1, undefined],
  ['daily total turned on', false, true, 60, 40, 100, 0.01, 1],
  // The raised goal reads the whole day's sum: 151 of 200.
  ['daily goal raised between tries', true, true, 50, 100, 200, 0.755, 151],
  // 60 of the old 100, then 1 under the lowered 50: the sum meets it.
  ['daily goal lowered between tries', true, true, 60, 0, 50, 1, 61],
  ['completed standalone then daily total', false, true, 100, 0, 100, 1, 1],
] as const)(
  'keeps each try scoring mode after an edit: %s',
  (_name, wasDaily, nowDaily, first, second, secondGoal, share, total) => {
    const done = share === 1;
    const old: ProgressInput['version'] = {
      ...input.version,
      dailyTotal: wasDaily,
      parts: [{ rounds: 1, steps: [{ exercise: 'pushup', goal: reps(100) }] }],
    };
    const middle: ProgressInput['version'] = {
      ...old,
      id: 'v2',
      parts: [{ rounds: 1, steps: [{ exercise: 'pushup', goal: reps(secondGoal) }] }],
    };
    const current = { ...middle, id: 'v3', dailyTotal: nowDaily };
    const data: ProgressInput = {
      ...input,
      version: current,
      versions: [old, middle],
      workouts: [
        workout('morning', 1),
        workout('noon', 2, { versionId: 'v2' }),
        workout('evening', 3, { versionId: 'v3' }),
      ],
      sets: readSets([
        set('morning', first, { goal: reps(100) }),
        set('noon', second, { goal: reps(secondGoal) }),
        set('evening', 1, { goal: reps(secondGoal) }),
      ]),
    };
    const calendar = runCalendar(data, '2026-11-02');
    expect(calendar.days[0].result).toMatchObject({
      done,
      share,
      shown: { id: 'evening' },
    });
    expect(calendar.days[0].result.total).toBe(total);
    expect(calendar.days[0].result.sets.map(({ workoutId }) => workoutId)).toEqual(
      nowDaily ? (wasDaily ? ['morning', 'noon', 'evening'] : ['evening']) : ['evening'],
    );
    expect(calendar.state.day).toBe(done ? 2 : 1);
  },
);

it('completes a daily total in ten small tries', () => {
  const workouts = Array.from({ length: 10 }, (_, i) => workout(String(i), i));
  const data = { ...daily, workouts, sets: readSets(workouts.map(({ id }) => set(id, 50))) };
  expect(runCalendar(data, '2026-11-02').state.day).toBe(2);
});

it('starts a new daily sum when an edit swaps the exercise: 30 s of plank are not 30000 push-ups', () => {
  const plank = {
    ...daily.version,
    parts: [{ rounds: 1, steps: [{ exercise: 'plank', goal: seconds(60) }] }],
  } satisfies ProgressInput['version'];
  const pushups = { ...daily.version, id: 'v2' };
  const data: ProgressInput = {
    ...daily,
    version: pushups,
    versions: [plank, pushups],
    workouts: [workout('morning', 1), workout('evening', 2, { versionId: 'v2' })],
    sets: readSets([
      set('morning', 0, { exercise: 'plank', goal: seconds(60), heldMs: 30_000 }),
      set('evening', 10),
    ]),
  };
  expect(runCalendar(data, '2026-11-02').days[0].result).toMatchObject({ done: false, total: 10 });
});
