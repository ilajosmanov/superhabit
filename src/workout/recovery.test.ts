import { disk, files, modified, modules, reset } from '@/workout/__fixtures__/session';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vite-plus/test';
import { eq } from 'drizzle-orm';
import { createActor, fromPromise } from 'xstate';

import {
  deleteOldVideos,
  deleteOrphanVideos,
  discardWorkout,
  findOpenWorkout,
  freeUpSpace,
  logSet,
  saveOpenWorkout,
  workoutStart,
} from './store';
import { reps } from '@/workout/plan/plan';
import { recovery } from './recovery';
import type { StepResult } from '@/workout/plan/results';
import { db, migrateDatabase } from '@/storage/__fixtures__/database';
import * as schema from '@/storage/schema';

vi.mock('expo-file-system', () => modules['expo-file-system']);
vi.mock('reprepgo-gzip-file', () => modules['reprepgo-gzip-file']);
vi.mock('@/storage/database', () => import('@/storage/__fixtures__/database'));
vi.mock('expo-constants', () => ({ default: { expoConfig: { version: '1.0.0' } } }));

const set = (planStep: number, endedAt: number): StepResult => ({
  id: `s${planStep}`,
  workoutId: 'left',
  planStep,
  counterVersion: '1.0.0',
  exercise: 'pushup',
  round: 1,
  startedAt: endedAt - 1000,
  endedAt,
  goal: reps(10),
  reps: 10,
  noReps: 0,
  heldMs: 0,
  attempts: [],
  takes: [],
  stats: null,
});

beforeAll(migrateDatabase);
afterEach(reset);

describe('a workout left open', () => {
  it('deletes a killed set video at startup, keeping videos of saved and recoverable sets', () => {
    const saved = workoutStart('saved', { runId: null, versionId: null }, new Date());
    logSet(saved, { ...set(0, 5_000), id: 'saved-set', workoutId: 'saved' });
    saveOpenWorkout('saved');
    const open = workoutStart('left', { runId: null, versionId: null }, new Date());
    logSet(open, set(0, 9_000));
    files.add('document/local/videos/saved-set-0.mp4');
    files.add('document/local/videos/s0-0.mp4');
    files.add('document/local/videos/killed-set-0.mp4');

    deleteOrphanVideos();

    expect(findOpenWorkout()).toEqual({ id: 'left' });
    saveOpenWorkout('left');
    expect(files).toEqual(
      new Set(['document/local/videos/saved-set-0.mp4', 'document/local/videos/s0-0.mp4']),
    );
  });

  it("keeps a day's videos 30 days; a workout still open keeps its own", () => {
    const daysAgo = (n: number) => new Date(2026, 10, 11 - n, 12);
    for (const [id, n] of [
      ['old', 31],
      ['kept', 30],
    ] as const) {
      const done = workoutStart(id, { runId: null, versionId: null }, daysAgo(n));
      logSet(done, { ...set(0, daysAgo(n).getTime()), id: `${id}-set`, workoutId: id });
      saveOpenWorkout(id);
      files.add(`document/local/videos/${id}-set-0.mp4`);
    }
    const open = workoutStart('left', { runId: null, versionId: null }, daysAgo(40));
    logSet(open, set(0, daysAgo(40).getTime()));
    files.add('document/local/videos/s0-0.mp4');

    deleteOldVideos('2026-11-11', () => false);

    expect(files).toEqual(
      new Set(['document/local/videos/kept-set-0.mp4', 'document/local/videos/s0-0.mp4']),
    );
  });

  it('a video whose set is not on this phone goes once its file is 30 days old', () => {
    const day = 24 * 60 * 60_000;
    for (const [name, age] of [
      ['gone-set-0.mp4', 31 * day],
      ['recent-set-0.mp4', 29 * day],
    ] as const) {
      files.add(`document/local/videos/${name}`);
      modified.set(`document/local/videos/${name}`, Date.now() - age);
    }

    deleteOldVideos('2026-11-11', () => false);

    expect(files).toEqual(new Set(['document/local/videos/recent-set-0.mp4']));
  });

  it('keeps an old take that still waits for its backup, and drops the backed-up one', () => {
    const old = new Date(2026, 9, 1, 12);
    logSet(workoutStart('old', { runId: null, versionId: null }, old), {
      ...set(0, old.getTime()),
      id: 'old-set',
      workoutId: 'old',
    });
    saveOpenWorkout('old');
    files.add('document/local/videos/old-set-0.mp4');
    files.add('document/local/videos/old-set-1.mp4');

    deleteOldVideos('2026-11-11', (setId, take) => setId === 'old-set' && take === 1);

    expect(files).toEqual(new Set(['document/local/videos/old-set-1.mp4']));
  });

  it('tells the keep rule which old takes belong to a workout the server refused, so they can go', () => {
    const old = new Date(2026, 9, 1, 12);
    for (const id of ['refused', 'waiting']) {
      logSet(workoutStart(id, { runId: null, versionId: null }, old), {
        ...set(0, old.getTime()),
        id: `${id}-set`,
        workoutId: id,
      });
      saveOpenWorkout(id);
      files.add(`document/local/videos/${id}-set-0.mp4`);
    }
    db()
      .update(schema.outbox)
      .set({ lastError: 'workout: more than 200 sets' })
      .where(eq(schema.outbox.entityId, 'refused'))
      .run();

    deleteOldVideos('2026-11-11', (_setId, _take, _file, refused) => !refused);

    expect(files).toEqual(new Set(['document/local/videos/waiting-set-0.mp4']));
  });

  it('low on space, drops the oldest backed-up copies until there is room, never one not backed up', () => {
    const GB = 1024 ** 3;
    const day = 24 * 60 * 60_000;
    for (const [name, age] of [
      ['newest-0.mp4', 1],
      ['oldest-0.mp4', 9],
      ['middle-0.mp4', 5],
      ['only-here-0.mp4', 20],
    ] as const) {
      files.add(`document/local/videos/${name}`);
      modified.set(`document/local/videos/${name}`, Date.now() - age * day);
    }
    const videos = () => [...files].filter((f) => f.includes('/videos/')).length;
    Object.defineProperty(disk, 'free', {
      configurable: true,
      get: () => 2 * GB - videos() * 0.5 * GB,
      set: () => {},
    });

    freeUpSpace((setId) => setId !== 'only-here');

    expect(files).toEqual(
      new Set(['document/local/videos/newest-0.mp4', 'document/local/videos/only-here-0.mp4']),
    );
    Object.defineProperty(disk, 'free', { configurable: true, writable: true, value: 64 * GB });
  });

  it('never deletes a trace with the old videos', () => {
    const old = new Date(2026, 9, 1, 12);
    logSet(workoutStart('old', { runId: null, versionId: null }, old), {
      ...set(0, old.getTime()),
      id: 'old-set',
      workoutId: 'old',
    });
    saveOpenWorkout('old');
    const traces = ['unasked', 'private', 'sent', 'unread', 'pending'].map(
      (folder) => `document/local/traces/${folder}/old-set.sht`,
    );
    for (const path of [...traces, 'document/local/videos/old-set-0.mp4']) files.add(path);

    deleteOldVideos('2026-11-11', () => false);

    expect(files).toEqual(new Set(traces));
  });

  it('discards every final and temporary trace copy, including pending uploads', () => {
    logSet(workoutStart('left', { runId: null, versionId: null }, new Date()), set(0, 1));
    for (const folder of ['unasked', 'private', 'sent', 'unread', 'pending'])
      for (const suffix of ['sht', 'sht.tmp'])
        files.add(`document/local/traces/${folder}/s0.${suffix}`);
    files.add('document/local/traces/private/other.sht');
    discardWorkout('left');
    expect(files).toEqual(new Set(['document/local/traces/private/other.sht']));
  });

  it('is found, and saved as ended when its last set ended, with one outbox row', () => {
    expect(findOpenWorkout()).toBeNull();
    const start = workoutStart('left', { runId: null, versionId: null }, new Date(1_000));
    logSet(start, set(0, 5_000));
    logSet(start, set(2, 9_000));
    expect(findOpenWorkout()).toEqual({ id: 'left' });

    saveOpenWorkout('left');

    expect(db().select().from(schema.workouts).all()).toEqual([
      expect.objectContaining({ id: 'left', status: 'done', endedAt: 9_000 }),
    ]);
    expect(db().select().from(schema.outbox).all()).toEqual([
      expect.objectContaining({ entity: 'workout', entityId: 'left', op: 'done' }),
    ]);
    expect(findOpenWorkout()).toBeNull();
  });

  it('ends at the last set of the plan, even when the clock went back during the workout', () => {
    const start = workoutStart('left', { runId: null, versionId: null }, new Date(10_000));
    logSet(start, set(0, 9_000));
    logSet(start, set(2, 4_000));

    saveOpenWorkout('left');

    expect(db().select().from(schema.workouts).all()[0].endedAt).toBe(4_000);
  });

  it('blocks a new workout until it is saved', () => {
    const left = workoutStart('left', { runId: null, versionId: null }, new Date());
    logSet(left, set(0, 5_000));
    const next = workoutStart('next', { runId: null, versionId: null }, new Date());
    const first = { ...set(0, 6_000), id: 'n0', workoutId: 'next' };
    expect(() => logSet(next, first)).toThrow();
    saveOpenWorkout('left');
    logSet(next, first);
    expect(findOpenWorkout()).toEqual({ id: 'next' });
  });
});

describe('recovery', () => {
  const offered = (save: () => void, discard: () => void) =>
    createActor(
      recovery.provide({
        actors: {
          save: fromPromise(async () => save()),
          discard: fromPromise(async () => discard()),
        },
      }),
      { input: { id: 'left' } },
    ).start();
  const settled = () => new Promise((resolve) => setTimeout(resolve));

  it('offers both again when Discard fails', async () => {
    const actor = offered(
      () => {},
      () => {
        throw new Error('disk I/O error');
      },
    );
    actor.send({ type: 'discard' });
    await settled();
    expect(actor.getSnapshot().value).toBe('discardFailed');
    actor.send({ type: 'save' });
    await settled();
    expect(actor.getSnapshot().status).toBe('done');
  });
});
