import * as plan from '@/workout/plan/plan';
import { editedGrowth } from './__fixtures__/progress';
import { readSets } from '@/workout/plan/logged-set';
import { expect, it, vi } from 'vite-plus/test';

import {
  arenaRun,
  challengePage,
  dayLog,
  complexOnes,
  sessionChallenge,
  yourRuns,
  type Library,
} from './library-view';
import { OURS } from './suggested';
import { reps, storedPlan } from '@/workout/plan/plan';

const version = (id: string, name: string, days: number) => ({
  id,
  challengeId: 'c',
  number: 1,
  name,
  days,
  dailyTotal: false,
  restartOnMiss: false,
  plan: [{ steps: [{ exercise: 'pushup', goal: reps(10) }], rounds: 1 }],
  createdAt: 0,
});

it('keeps the Done page on the version the session started on when the challenge is edited meanwhile', () => {
  const library: Library = {
    challenges: [
      { id: 'c', owner: 'local', visibility: 'private', currentVersionId: 'v2', retiredAt: null },
    ],
    versions: [version('v1', 'Old', 1), version('v2', 'New', 2)],
    runs: [
      {
        id: 'r',
        challengeId: 'c',
        pinnedVersionId: null,
        groupChallengeId: null,
        startedOn: '2026-11-09',
        endedOn: null,
        endReason: null,
      },
    ],
    workouts: [],
    sets: readSets([]),
  };
  const during = { workoutId: 'w', versionId: 'v1' };

  expect(sessionChallenge(library, 'r', '2026-11-09', during).run).toMatchObject({
    day: 1,
    days: 1,
  });
  expect(sessionChallenge(library, 'r', '2026-11-09').run).toMatchObject({ day: 1, days: 2 });
});

it("lists a day's saved workouts oldest first, with their names, run days and the plans their reels play by", () => {
  const run = (id: string, ended: boolean) => ({
    id,
    challengeId: 'c',
    pinnedVersionId: null,
    groupChallengeId: null,
    startedOn: '2026-11-08',
    endedOn: ended ? '2026-11-09' : null,
    endReason: ended ? ('left' as const) : null,
  });
  const workout = (
    id: string,
    runId: string | null,
    day: string,
    startedAt: number,
    done = true,
  ) => ({
    id,
    runId,
    versionId: runId && 'v1',
    day,
    status: done ? ('done' as const) : ('open' as const),
    startedAt,
    endedAt: done ? startedAt + 1 : null,
    tzOffsetMin: 60,
    tz: 'Europe/Prague',
    appVersion: '1',
  });
  const set = (workoutId: string, exercise: string, reps: number, heldMs = 0) => ({
    id: `${workoutId}-s`,
    workoutId,
    planStep: 0,
    exercise,
    goal: exercise === 'pushup' ? { type: 'reps', n: 10 } : { type: 'max' },
    reps,
    noReps: 0,
    heldMs,
    startedAt: 0,
    endedAt: 1,
  });
  const library: Library = {
    challenges: [
      { id: 'c', owner: 'local', visibility: 'private', currentVersionId: 'v1', retiredAt: null },
      { id: 'c2', owner: 'local', visibility: 'private', currentVersionId: 'v2', retiredAt: null },
      { id: 'c3', owner: 'local', visibility: 'private', currentVersionId: 'v3', retiredAt: null },
    ],
    versions: [
      version('v1', 'Floor', 3),
      { ...version('v2', 'Strict', 3), challengeId: 'c2', restartOnMiss: true },
      {
        ...version('v3', 'Newer', 3),
        challengeId: 'c3',
        plan: [{ steps: [{ exercise: 'muscle-up', goal: reps(5) }], rounds: 1 }],
      },
    ],
    runs: [
      run('going', false),
      run('left', true),
      { ...run('strict', false), challengeId: 'c2', startedOn: '2026-11-09' },
      { ...run('newer', false), challengeId: 'c3' },
    ],
    workouts: [
      workout('pushups', 'going', '2026-11-09', 2000),
      workout('plank', null, '2026-11-09', 1000),
      workout('nothing', null, '2026-11-09', 3000),
      workout('gave-up', 'left', '2026-11-09', 4000),
      workout('open', null, '2026-11-09', 5000, false),
      workout('before', null, '2026-11-08', 500),
      { ...workout('short', 'strict', '2026-11-09', 6000), versionId: 'v2' },
      { ...workout('newer', 'newer', '2026-11-09', 7000), versionId: 'v3' },
    ],
    sets: readSets([
      set('pushups', 'pushup', 8),
      set('plank', 'plank', 0, 65_000),
      set('nothing', 'squat', 0),
      set('gave-up', 'pushup', 4),
      set('open', 'squat', 5),
      set('before', 'squat', 9),
      set('short', 'pushup', 4),
      set('newer', 'pushup', 3),
    ]),
  };

  const rows = dayLog(library, '2026-11-09', '2026-11-10');

  expect(rows.map(({ workoutId }) => workoutId)).toEqual([
    'plank',
    'pushups',
    'gave-up',
    'short',
    'newer',
  ]);
  expect(rows[0]).toMatchObject({
    name: 'Plank',
    free: true,
    held: true,
    heldMs: 65_000,
  });
  expect(rows[1]).toMatchObject({
    name: 'Floor',
    free: false,
    reps: 8,
    runDay: { number: 2, of: 3 },
  });
  expect(rows[2]).toMatchObject({ runDay: { number: 2, of: 3 } });
  expect(rows[3]).toMatchObject({ name: 'Strict', runDay: { number: 1, of: 3 } });
  expect(rows[4]).toMatchObject({ name: 'Newer', runDay: null, steps: null });
});

it('keeps zero amounts for unstarted training sets and resolves history and the day log on their own growing target', () => {
  const schedule = ['training', 'rest', 'training', 'rest', 'training'];
  const library: Library = {
    challenges: [
      { id: 'c', owner: 'local', visibility: 'private', currentVersionId: 'v1', retiredAt: null },
    ],
    versions: [
      {
        ...version('v1', 'Growing', 5),
        plan: {
          type: 'scheduled',
          schedule,
          session: [
            {
              rounds: 1,
              steps: [
                { exercise: 'pushup', goal: { type: 'reps', n: 10, last: 30 } },
                { exercise: 'squat', goal: reps(30) },
              ],
            },
          ],
        },
      },
    ],
    runs: [
      {
        id: 'r',
        challengeId: 'c',
        pinnedVersionId: 'v1',
        groupChallengeId: null,
        startedOn: '2026-11-09',
        endedOn: null,
        endReason: null,
      },
    ],
    workouts: [
      {
        id: 'w',
        runId: 'r',
        versionId: 'v1',
        day: '2026-11-11',
        status: 'done',
        startedAt: 1,
        endedAt: 2,
        tzOffsetMin: 120,
        tz: 'Europe/Tallinn',
        appVersion: '1',
      },
    ],
    sets: readSets([
      {
        id: 's',
        workoutId: 'w',
        planStep: 0,
        exercise: 'pushup',
        goal: reps(20),
        reps: 10,
        heldMs: 0,
        startedAt: 1,
        endedAt: 2,
      },
    ]),
  };
  const joined = challengePage(library, 'c', '2026-11-13')?.joined;
  if (!joined) throw new Error('expected a readable challenge');
  expect(joined.amounts.map(({ done }) => done)).toEqual([[0, 0], [], [10, 0], [], [0, 0]]);
  expect(joined.run.progress[2]).toBe(0.25);
  expect(dayLog(library, '2026-11-11', '2026-11-13')[0].steps?.[0].goal).toEqual(reps(20));
});

it('keeps Home, joined history and the day log readable after editing a growing run that restarted', () => {
  const versions = [editedGrowth.version, ...editedGrowth.versions];
  const library: Library = {
    challenges: [
      { id: 'c', owner: 'local', visibility: 'private', currentVersionId: 'v2', retiredAt: null },
    ],
    versions: versions.map((v) => ({
      ...version(v.id, 'Growing', v.days),
      restartOnMiss: v.restartOnMiss,
      plan: storedPlan(v),
    })),
    runs: [{ ...editedGrowth.run, challengeId: 'c', groupChallengeId: null }],
    workouts: editedGrowth.workouts.map((w) => ({
      ...w,
      endedAt: w.startedAt + 1,
      tzOffsetMin: 120,
      tz: 'Europe/Tallinn',
      appVersion: '1',
    })),
    sets: editedGrowth.sets,
  };
  const joined = challengePage(library, 'c', '2026-11-13')?.joined;
  if (!joined) throw new Error('expected a readable challenge');
  expect(joined.run.progress).toEqual([1, 0, 1, 0.5, 0]);
  const history = joined.amounts[3];
  expect(history.done).toEqual([10]);
  expect(history.session?.[0].steps[0].goal).toEqual(reps(20));
  expect(dayLog(library, '2026-11-12', '2026-11-13')[0].steps?.[0].goal).toEqual(reps(20));
});

it('does not offer a session before a run starts, including day zero after timezone travel', () => {
  const library: Library = {
    challenges: [
      { id: 'c', owner: 'local', visibility: 'private', currentVersionId: 'v1', retiredAt: null },
    ],
    versions: [version('v1', 'Tomorrow', 3)],
    runs: [
      { ...editedGrowth.run, startedOn: '2026-11-10', challengeId: 'c', groupChallengeId: null },
    ],
    workouts: [],
    sets: readSets([]),
  };
  expect(sessionChallenge(library, 'run', '2026-11-09')).toMatchObject({
    challenge: null,
    run: { day: 0 },
  });
});

it('keeps a year of 200-set workouts light on Home and builds amounts only on its challenge page', () => {
  const library: Library = {
    challenges: [
      { id: 'c', owner: 'local', visibility: 'private', currentVersionId: 'v1', retiredAt: null },
    ],
    versions: [
      {
        ...version('v1', 'A year of training', 365),
        plan: [{ rounds: 200, steps: [{ exercise: 'pushup', goal: reps(10) }] }],
      },
    ],
    runs: [
      { ...editedGrowth.run, challengeId: 'c', groupChallengeId: null, startedOn: '2026-01-01' },
    ],
    workouts: [],
    sets: readSets([]),
  };
  const resolve = vi.spyOn(plan, 'sessionOn');
  try {
    const [home] = yourRuns(library, '2026-12-31');
    expect(home.challenge && home.run.progress).toHaveLength(365);
    expect(home).not.toHaveProperty('amounts');
    expect(resolve).toHaveBeenCalledTimes(1);
    const page = challengePage(library, 'c', '2026-12-31')?.joined;
    expect(page?.amounts).toHaveLength(365);
    expect(page?.amounts[364].done).toEqual(Array(200).fill(0));
  } finally {
    resolve.mockRestore();
  }
});

it('counts toward the free limit your complex challenges still kept, but not ours retuned', () => {
  const one = (exercise: 'pushup' | 'squat' | 'rest') => ({
    exercise,
    goal: exercise === 'rest' ? { type: 'seconds' as const, n: 60 } : reps(10),
  });
  const part = (...steps: ReturnType<typeof one>[]) => ({ steps, rounds: 3 });
  const made = (id: string, plan: unknown[], owner = 'local', retiredAt: number | null = null) => ({
    challenge: {
      id,
      owner,
      visibility: 'private' as const,
      currentVersionId: `v-${id}`,
      retiredAt,
    },
    version: { ...version(`v-${id}`, id, 7), challengeId: id, plan },
  });
  const all = [
    made('circuit', [part(one('squat'), one('rest'), one('pushup'), one('squat'))]),
    made('ours tuned', [part(one('pushup'), one('rest'), one('squat'))]),
    made('two parts', [part(one('pushup')), part(one('pushup'))]),
    made('sets with rests', [part(one('pushup'), one('rest'), one('pushup'))]),
    made('archived', [part(one('pushup'), one('squat'))], 'local', 1),
    made('ours', [part(one('pushup'), one('squat'))], OURS),
  ];
  const library: Library = {
    challenges: all.map(({ challenge }) => challenge),
    versions: all.map(({ version }) => version),
    runs: [],
    workouts: [],
    sets: readSets([]),
  };
  expect(complexOnes(library)).toEqual(['circuit', 'two parts']);
});

it("picks the arena run of the reader's own cycle when another phone already started the next one", () => {
  const cycle = (id: string, startedOn: string, endedOn: string | null) => ({
    id,
    challengeId: `copy-${id}`,
    pinnedVersionId: `v-${id}`,
    groupChallengeId: 'arena',
    startedOn,
    endedOn,
    endReason: endedOn ? ('left' as const) : null,
  });
  const copy = (id: string) => ({
    id: `copy-${id}`,
    owner: 'local',
    visibility: 'private' as const,
    currentVersionId: `v-${id}`,
    retiredAt: null,
  });
  const library: Library = {
    challenges: [copy('one'), copy('two')],
    versions: [
      { ...version('v-one', 'Arena', 7), challengeId: 'copy-one' },
      { ...version('v-two', 'Arena', 7), challengeId: 'copy-two' },
    ],
    runs: [cycle('one', '2026-12-01', '2026-12-08'), cycle('two', '2026-12-08', null)],
    workouts: [],
    sets: readSets([]),
  };
  expect(arenaRun(library, 'arena', '2026-12-07')).toMatchObject({ runId: 'one', run: { day: 7 } });
  expect(arenaRun(library, 'arena', '2026-12-08')).toMatchObject({ runId: 'two', run: { day: 1 } });
  const waiting = { ...library, runs: [cycle('one', '2026-12-10', null)] };
  expect(arenaRun(waiting, 'arena', '2026-12-07')).toMatchObject({ runId: 'one', run: { day: 0 } });
});
