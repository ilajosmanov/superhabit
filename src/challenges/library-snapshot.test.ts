import { modules } from '@/workout/__fixtures__/session';
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vite-plus/test';
import { createActor } from 'xstate';

import { create, join, seed } from './library';
import { librarySnapshot } from './library-snapshot';
import { yourRuns } from './library-view';
import { SUGGESTED_CHALLENGES } from './suggested';
import { todayPlan } from './today-plan';
import { transact } from '@/storage/changes';
import { db, migrateDatabase } from '@/storage/__fixtures__/database';
import * as schema from '@/storage/schema';
import { defineChallenge, reps } from '@/workout/plan/plan';
import { discardWorkout, logSet, saveWorkout, workoutStart, type LogTarget } from '@/workout/store';

vi.mock('expo-file-system', () => modules['expo-file-system']);
vi.mock('reprepgo-gzip-file', () => modules['reprepgo-gzip-file']);
vi.mock('@/storage/database', () => import('@/storage/__fixtures__/database'));
vi.mock('expo', () => ({ uuid: { v4: () => crypto.randomUUID() } }));
vi.mock('expo-constants', () => ({ default: { expoConfig: { version: '1.0.0' } } }));

const squats = defineChallenge({
  name: 'Squats',
  days: 7,
  restartOnMiss: false,
  dailyTotal: false,
  parts: [{ steps: [{ exercise: 'squat', goal: reps(20) }], rounds: 1 }],
});

const FREE: LogTarget = { runId: null, versionId: null };

const actors: { stop: () => void }[] = [];

/** The library as a screen mounted now would read it. */
const started = () => {
  const actor = createActor(librarySnapshot).start();
  actors.push(actor);
  return () => {
    const { value } = actor.getSnapshot().context;
    if (!value) throw new Error('the library was not read');
    return value;
  };
};

function log(workoutId: string, setId: string, planStep: number, target: LogTarget = FREE) {
  logSet(workoutStart(workoutId, target, new Date()), {
    id: setId,
    workoutId,
    planStep,
    exercise: 'squat',
    round: 1,
    goal: reps(20),
    reps: 20,
    noReps: 0,
    heldMs: 0,
    startedAt: Date.now() + planStep,
    endedAt: Date.now() + planStep + 1,
    counterVersion: '1',
    attempts: [],
    takes: [],
    stats: null,
  });
}

beforeAll(migrateDatabase);
beforeEach(() => {
  vi.useFakeTimers({ now: new Date(2026, 10, 11, 12) });
  for (const table of [
    schema.sets,
    schema.workouts,
    schema.runs,
    schema.challengeVersions,
    schema.challenges,
    schema.outbox,
  ])
    db().delete(table).run();
  seed();
});
afterEach(() => {
  vi.useRealTimers();
  for (const actor of actors.splice(0)) actor.stop();
});

it('has a challenge and its run by the time create returns, so its page opens filled in', () => {
  const library = started();
  const before = library().versions;
  const id = create(squats);
  expect(library().challenges.map((c) => c.id)).toContain(id);
  expect(library().versions.some((v) => v.challengeId === id && v.name === 'Squats')).toBe(true);
  expect(library().runs.map((r) => r.challengeId)).toEqual([id]);
  // Ours were parsed already: only the new version is new.
  expect(
    library()
      .versions.filter((v) => !before.includes(v))
      .map((v) => v.challengeId),
  ).toEqual([id]);
});

it('reads only what a write changed: a join keeps the versions the views have parsed', () => {
  const library = started();
  const before = library();
  join(SUGGESTED_CHALLENGES[0].id);
  expect(library().runs).toHaveLength(1);
  expect(library().versions).toBe(before.versions);
  expect(library().sets).toBe(before.sets);
  // A table no screen reads from the library: the same snapshot, so nothing renders again.
  const joined = library();
  transact((tx) => tx.delete(schema.outbox).run());
  expect(library()).toBe(joined);
});

it("follows a workout set by set, its Done and a discard, without reading other workouts' sets again", () => {
  const library = started();
  log('first', 'a', 0);
  saveWorkout('first');
  const kept = library().sets.get('first');
  log('second', 'b', 0);
  log('second', 'c', 1);
  expect(
    library()
      .sets.get('second')
      ?.map((set) => set.id),
  ).toEqual(['b', 'c']);
  expect(library().sets.get('first')).toBe(kept);
  expect(library().workouts.map(({ id, status }) => [id, status])).toEqual([
    ['first', 'done'],
    ['second', 'open'],
  ]);
  // Piece by piece it ends where one whole read does.
  expect(library()).toEqual(started()());
  discardWorkout('second');
  expect(library().sets.has('second')).toBe(false);
  expect(library().workouts.map(({ id }) => id)).toEqual(['first']);
  expect(library()).toEqual(started()());
});

it('renders only the run a write changed: the other runs keep their card and their row on Home', () => {
  const library = started();
  const mine = create(squats);
  join(SUGGESTED_CHALLENGES[0].id);
  const before = yourRuns(library(), '2026-11-11');
  const rows = todayPlan(before).rows;
  const [run] = library().runs.filter((r) => r.challengeId === mine);
  const other = before.find((entry) => entry.runId !== run.id);

  // Another challenge joined: both earlier runs read as they did.
  join(SUGGESTED_CHALLENGES[1].id);
  const joined = yourRuns(library(), '2026-11-11');
  expect(joined).toHaveLength(3);
  expect(before.every((entry) => joined.includes(entry))).toBe(true);
  expect(rows.every((row) => todayPlan(joined).rows.includes(row))).toBe(true);

  // Today's squats done: that run reads done, the others are still the same objects.
  const versionId = library().challenges.find((c) => c.id === mine)?.currentVersionId ?? null;
  log('w', 's', 0, { runId: run.id, versionId });
  saveWorkout('w');
  const done = yourRuns(library(), '2026-11-11');
  const squatted = done.find((entry) => entry.runId === run.id);
  expect(squatted?.challenge && squatted.run.progress).toEqual([1]);
  expect(done).toContain(other);
  expect(todayPlan(done).rows.filter((row) => !todayPlan(joined).rows.includes(row))).toEqual([
    expect.objectContaining({ runId: run.id, state: 'done' }),
  ]);
});
