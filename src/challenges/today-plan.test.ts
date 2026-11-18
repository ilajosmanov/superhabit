import { expect, it } from 'vite-plus/test';

// Each logged set carries the goal it was done against, as the session saves it.
import { set } from './__fixtures__/progress';
import { yourRuns, type Library } from './library-view';
import { todayPlan } from './today-plan';
import { readSets, type LoggedSet } from '@/workout/plan/logged-set';
import { MAX, reps, seconds, type Session } from '@/workout/plan/plan';

const today = '2026-11-09';
const pushups: Session = [{ steps: [{ exercise: 'pushup', goal: reps(10) }], rounds: 1 }];
const version = (
  id: string,
  changes: Partial<Library['versions'][number]> = {},
): Library['versions'][number] => ({
  id,
  challengeId: 'c',
  number: 1,
  name: 'Push-ups',
  days: 3,
  dailyTotal: false,
  restartOnMiss: false,
  plan: pushups,
  createdAt: 0,
  ...changes,
});
const run = (
  id: string,
  changes: Partial<Library['runs'][number]> = {},
): Library['runs'][number] => ({
  id,
  challengeId: 'c',
  pinnedVersionId: null,
  groupChallengeId: null,
  startedOn: today,
  endedOn: null,
  endReason: null,
  ...changes,
});
const workout = (
  id: string,
  runId: string,
  changes: Partial<Library['workouts'][number]> = {},
): Library['workouts'][number] => ({
  id,
  runId,
  versionId: 'v1',
  day: today,
  status: 'done',
  startedAt: 1,
  endedAt: 2,
  tzOffsetMin: 120,
  tz: 'Europe/Tallinn',
  appVersion: '1',
  ...changes,
});

function library(
  versions: Library['versions'],
  runs: Library['runs'],
  workouts: Library['workouts'] = [],
  sets: readonly LoggedSet[] = [],
): Library {
  return {
    challenges: [...new Set(versions.map(({ challengeId }) => challengeId))].map((id) => ({
      id,
      owner: 'local',
      visibility: 'private',
      currentVersionId: versions.findLast((v) => v.challengeId === id)?.id ?? '',
      retiredAt: null,
    })),
    versions,
    runs,
    workouts,
    sets: readSets(sets),
  };
}

it('puts a partial circuit before untouched runs and completed runs, with one fill per exercise set', () => {
  const circuit: Session = [
    {
      steps: [
        { exercise: 'pushup', goal: reps(10) },
        { exercise: 'rest', goal: seconds(30) },
        { exercise: 'plank', goal: seconds(20) },
        { exercise: 'rest', goal: seconds(30) },
      ],
      rounds: 2,
    },
  ];
  const data = library(
    [version('v1', { name: 'Floor', plan: circuit })],
    [run('done'), run('due-b'), run('started'), run('due-a')],
    [workout('partial', 'started'), workout('full', 'done')],
    [
      set('partial', 12, { goal: reps(10) }),
      set('partial', 0, { planStep: 2, exercise: 'plank', goal: seconds(20), heldMs: 10_000 }),
      set('partial', 5, { planStep: 4, goal: reps(10) }),
      set('full', 10, { goal: reps(10) }),
      set('full', 0, { planStep: 2, exercise: 'plank', goal: seconds(20), heldMs: 20_000 }),
      set('full', 10, { planStep: 4, goal: reps(10) }),
      set('full', 0, { planStep: 6, exercise: 'plank', goal: seconds(20), heldMs: 20_000 }),
    ],
  );

  const plan = todayPlan(yourRuns(data, today));

  expect(
    plan.rows.map(({ runId, state, status, sets }) => ({ runId, state, status, sets })),
  ).toEqual([
    { runId: 'started', state: 'started', status: 'TODAY 50%', sets: [1, 0.5, 0.5, 0] },
    { runId: 'due-b', state: 'due', status: 'DUE TODAY', sets: [0, 0, 0, 0] },
    { runId: 'due-a', state: 'due', status: 'DUE TODAY', sets: [0, 0, 0, 0] },
    { runId: 'done', state: 'done', status: 'DONE TODAY', sets: [1, 1, 1, 1] },
  ]);
  expect(plan.rows[0]).toMatchObject({
    challengeId: 'c',
    name: 'Floor',
    exercises: ['pushup', 'plank'],
    day: 1,
    days: 3,
  });
  expect(plan.left).toBe(3);
  expect(plan.counted).toBe(4);
  expect(plan.tomorrow).toEqual({ exercises: ['pushup', 'plank'], sets: 16 });
});

it('keeps scheduled rest after done, without a due count or fills even when a workout was saved', () => {
  const data = library(
    [
      version('v1'),
      version('rest-v', {
        challengeId: 'rest-c',
        plan: { type: 'scheduled', session: pushups, schedule: ['training', 'rest', 'training'] },
      }),
    ],
    [run('rest', { challengeId: 'rest-c', startedOn: '2026-11-08' }), run('done')],
    [workout('optional', 'rest', { versionId: 'rest-v' }), workout('full', 'done')],
    [set('optional', 10, { goal: reps(10) }), set('full', 10, { goal: reps(10) })],
  );

  const plan = todayPlan(yourRuns(data, today));

  expect(
    plan.rows.map(({ runId, state, status, sets }) => ({ runId, state, status, sets })),
  ).toEqual([
    { runId: 'done', state: 'done', status: 'DONE TODAY', sets: [1] },
    { runId: 'rest', state: 'rest', status: 'REST DAY', sets: [] },
  ]);
  expect(plan).toMatchObject({ left: 0, counted: 1 });
  expect(plan.tomorrow).toEqual({ exercises: ['pushup'], sets: 2 });
});

it('leaves a final-day run out of tomorrow and returns null when it is the only run', () => {
  const data = library(
    [version('v1')],
    [run('last', { startedOn: '2026-11-07' })],
    [workout('full', 'last')],
    [set('full', 10, { goal: reps(10) })],
  );

  expect(todayPlan(yourRuns(data, today))).toMatchObject({
    rows: [{ runId: 'last', day: 3, days: 3, state: 'done', sets: [1] }],
    left: 0,
    counted: 1,
    tomorrow: null,
  });
});

it('shows zero sets for an all-rest tomorrow, and excludes resting and final-day runs from a mixed tomorrow', () => {
  const squats: Session = [{ steps: [{ exercise: 'squat', goal: reps(20) }], rounds: 2 }];
  const data = library(
    [
      version('v1', {
        plan: { type: 'scheduled', session: pushups, schedule: ['training', 'rest', 'training'] },
      }),
      version('squat-v', { challengeId: 'squat-c', plan: squats }),
      version('last-v', {
        challengeId: 'last-c',
        days: 1,
        plan: [{ steps: [{ exercise: 'situp', goal: reps(10) }], rounds: 1 }],
      }),
    ],
    [run('rest-tomorrow')],
  );

  expect(todayPlan(yourRuns(data, today)).tomorrow).toEqual({ exercises: [], sets: 0 });
  expect(
    todayPlan(
      yourRuns(
        {
          ...data,
          runs: [
            ...data.runs,
            run('squats', { challengeId: 'squat-c' }),
            run('last', { challengeId: 'last-c' }),
          ],
        },
        today,
      ),
    ).tomorrow,
  ).toEqual({ exercises: ['squat'], sets: 2 });
});

it("shows today's try as it was done on its old version, but lists tomorrow in row order on current versions", () => {
  const edited: Session = [{ steps: [{ exercise: 'squat', goal: reps(20) }], rounds: 2 }];
  const data = library(
    [
      version('v1'),
      version('v2', { name: 'Legs now', plan: edited }),
      version('core-v', {
        challengeId: 'core-c',
        plan: [{ steps: [{ exercise: 'plank', goal: seconds(30) }], rounds: 1 }],
      }),
    ],
    [run('core', { challengeId: 'core-c' }), run('edited')],
    [workout('old-try', 'edited')],
    [set('old-try', 5, { goal: reps(10) })],
  );

  const plan = todayPlan(yourRuns(data, today));

  expect(plan.rows[0]).toMatchObject({
    runId: 'edited',
    name: 'Legs now',
    // The push-ups you started today, not the squats the edit asks from tomorrow.
    exercises: ['pushup'],
    state: 'started',
    status: 'TODAY 50%',
    sets: [0.5],
  });
  expect(plan.rows[1]).toMatchObject({ runId: 'core', sets: [0] });
  expect(plan.tomorrow).toEqual({ exercises: ['squat', 'plank'], sets: 3 });
});

it('fills a daily total as one set from every saved try, leaving an open workout out', () => {
  const data = library(
    [
      version('v1', {
        dailyTotal: true,
        plan: [{ steps: [{ exercise: 'pushup', goal: reps(100) }], rounds: 1 }],
      }),
    ],
    [run('daily')],
    [
      workout('morning', 'daily'),
      workout('lunch', 'daily', { startedAt: 3 }),
      workout('open', 'daily', { startedAt: 5, status: 'open', endedAt: null }),
    ],
    [
      set('morning', 25, { goal: reps(100) }),
      set('lunch', 39, { goal: reps(100) }),
      set('open', 100, { goal: reps(100) }),
    ],
  );

  expect(todayPlan(yourRuns(data, today))).toMatchObject({
    rows: [{ state: 'started', status: 'TODAY 64%', sets: [0.64] }],
    left: 1,
    counted: 1,
    tomorrow: { exercises: ['pushup'], sets: 1 },
  });
});

it('keeps runs needing an app update apart from today and tomorrow, so a day with only those is never empty', () => {
  const data = library(
    [
      version('v1'),
      version('future-v', {
        challengeId: 'future-c',
        plan: [{ steps: [{ exercise: 'muscle-up', goal: reps(5) }], rounds: 1 }],
      }),
    ],
    [run('future', { challengeId: 'future-c' }), run('known')],
  );

  const plan = todayPlan(yourRuns(data, today));

  expect(plan.rows.map(({ runId }) => runId)).toEqual(['known']);
  expect(plan).toMatchObject({
    left: 1,
    counted: 1,
    tomorrow: { exercises: ['pushup'], sets: 1 },
  });
  expect(plan.outdated.map(({ runId }) => runId)).toEqual(['future']);
  expect(todayPlan(yourRuns({ ...data, runs: data.runs.slice(0, 1) }, today))).toMatchObject({
    rows: [],
    tomorrow: null,
    outdated: [{ runId: 'future' }],
  });
});

it("fills a growing goal against today's number, not day 1's", () => {
  const data = library(
    [
      version('v1', {
        plan: [
          { steps: [{ exercise: 'pushup', goal: { type: 'reps', n: 10, last: 30 } }], rounds: 1 },
        ],
      }),
    ],
    [run('growing', { startedOn: '2026-11-07' })],
    [workout('today', 'growing')],
    [set('today', 20, { goal: reps(30) })],
  );

  expect(todayPlan(yourRuns(data, today)).rows[0]).toMatchObject({ day: 3, state: 'started' });
  expect(todayPlan(yourRuns(data, today)).rows[0].sets[0]).toBeCloseTo(2 / 3);
});

it('words what today asks the way Home reads it', () => {
  const rest = { exercise: 'rest', goal: seconds(60) } as const;
  const cases: [Session, string][] = [
    [[{ steps: [{ exercise: 'pushup', goal: reps(1) }], rounds: 1 }], '1 rep'],
    [[{ steps: [{ exercise: 'plank', goal: seconds(45) }], rounds: 1 }], '45 sec hold'],
    [[{ steps: [{ exercise: 'plank', goal: seconds(120) }], rounds: 1 }], '2 min hold'],
    [[{ steps: [{ exercise: 'plank', goal: seconds(90) }], rounds: 1 }], '1:30 hold'],
    [[{ steps: [{ exercise: 'pushup', goal: MAX }], rounds: 1 }], 'Max'],
    // Rests between repeats aren't sets.
    [[{ steps: [{ exercise: 'pushup', goal: reps(10) }, rest], rounds: 3 }], '3 × 10 reps'],
    // The same number on different exercises is a circuit, not one set repeated.
    [
      [
        {
          steps: [
            { exercise: 'pushup', goal: reps(10) },
            { exercise: 'squat', goal: reps(10) },
          ],
          rounds: 3,
        },
      ],
      '3 rounds',
    ],
    [
      [
        { steps: [{ exercise: 'pushup', goal: reps(10) }], rounds: 2 },
        { steps: [{ exercise: 'squat', goal: reps(20) }], rounds: 2 },
      ],
      '4 sets',
    ],
  ];
  const data = library(
    cases.map(([plan], i) => version(`v${i}`, { challengeId: `c${i}`, plan })),
    cases.map((_, i) => run(`r${i}`, { challengeId: `c${i}` })),
  );
  const tasks = todayPlan(yourRuns(data, today)).rows.map(({ runId, task }) => [runId, task]);
  expect(Object.fromEntries(tasks)).toEqual(
    Object.fromEntries(cases.map(([, words], i) => [`r${i}`, words])),
  );
});

it("words a growing goal at today's number, and leaves a run that hasn't started out of today", () => {
  const data = library(
    [
      version('v1', {
        days: 5,
        plan: [
          { steps: [{ exercise: 'pushup', goal: { type: 'reps', n: 10, last: 30 } }], rounds: 1 },
        ],
      }),
    ],
    // The clock moved back across midnight: one run starts tomorrow, on its day 0.
    [run('growing', { startedOn: '2026-11-07' }), run('early', { startedOn: '2026-11-10' })],
  );

  const plan = todayPlan(yourRuns(data, today));

  expect(plan.rows.map(({ runId, task }) => ({ runId, task }))).toEqual([
    { runId: 'growing', task: '20 reps' },
  ]);
  expect(plan).toMatchObject({ left: 1, counted: 1, tomorrow: { exercises: ['pushup'], sets: 2 } });
  // Alone it still has a tomorrow, so Home doesn't take you for someone who joined nothing.
  expect(todayPlan(yourRuns({ ...data, runs: data.runs.slice(1) }, today))).toMatchObject({
    rows: [],
    tomorrow: { exercises: ['pushup'], sets: 1 },
  });
});
