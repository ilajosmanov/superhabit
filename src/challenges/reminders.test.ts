import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vite-plus/test';

import { create, keepArenaRuns, seed } from './library';
import { yourRuns, type Library } from './library-view';
import { remindersOf } from './reminders';
import { today } from '@/lib/day';
import { db, migrateDatabase } from '@/storage/__fixtures__/database';
import * as schema from '@/storage/schema';
import { modules } from '@/workout/__fixtures__/session';
import { readSets } from '@/workout/plan/logged-set';
import { defineChallenge, reps } from '@/workout/plan/plan';
import { logSet, saveWorkout, workoutStart } from '@/workout/store';

vi.mock('expo-file-system', () => modules['expo-file-system']);
vi.mock('reprepgo-gzip-file', () => modules['reprepgo-gzip-file']);
vi.mock('@/storage/database', () => import('@/storage/__fixtures__/database'));
vi.mock('expo', () => ({
  uuid: {
    v4: () => crypto.randomUUID(),
    v5: (name: string, namespace: string) => `${namespace}:${name}`,
    namespace: { url: 'url' },
  },
}));
vi.mock('expo-constants', () => ({ default: { expoConfig: { version: '1.0.0' } } }));

const library = (): Library => ({
  challenges: db().select().from(schema.challenges).all(),
  versions: db().select().from(schema.challengeVersions).all(),
  runs: db().select().from(schema.runs).all(),
  workouts: db().select().from(schema.workouts).all(),
  sets: readSets(db().select().from(schema.sets).all()),
});

const running = () => yourRuns(library(), today());
const planned = () => remindersOf(running(), new Date());
const ids = () => planned().map(({ id }) => id);

const challenge = (
  name: string,
  days: number,
  schedule?: ('training' | 'rest')[],
  exercise: 'squat' | 'pushup' = 'squat',
) =>
  defineChallenge({
    name,
    days,
    restartOnMiss: false,
    dailyTotal: false,
    parts: [{ steps: [{ exercise, goal: reps(20) }], rounds: 3 }],
    ...(schedule && { schedule }),
  });

const arena = (arenaId: string, name: string, days: number) =>
  keepArenaRuns([{ arenaId, startsOn: today(), challenge: challenge(name, days) }]);

function trainToday(runId: string) {
  const entry = running().find((one) => one.runId === runId);
  if (!entry?.challenge) throw new Error(`${runId} is not running`);
  const workoutId = crypto.randomUUID();
  for (const round of [1, 2, 3])
    logSet(workoutStart(workoutId, { runId, versionId: entry.challenge.id }, new Date()), {
      id: crypto.randomUUID(),
      workoutId,
      planStep: round - 1,
      counterVersion: '1.0.0',
      exercise: 'squat',
      round,
      startedAt: Date.now(),
      endedAt: Date.now() + 1,
      goal: reps(20),
      reps: 20,
      noReps: 0,
      heldMs: 0,
      attempts: [],
      takes: [],
      stats: null,
    });
  saveWorkout(workoutId);
}

const nov = (date: number, hour: number) => new Date(2026, 10, date, hour).getTime();

beforeAll(migrateDatabase);
beforeEach(() => {
  vi.useFakeTimers({ now: new Date(2026, 10, 11, 8) });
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
afterEach(() => vi.useRealTimers());

describe('morning reminders', () => {
  it('skips rest days, and drops the away nudge on a day that already has a morning', () => {
    const id = create(challenge('Squats', 4, ['training', 'rest', 'training', 'training']));
    const [{ runId }] = running();
    const url = `/challenge/${id}?run=${runId}`;
    const morning = { channel: 'reminders', title: 'Squats', url };
    expect(planned()).toEqual([
      { ...morning, id: 'morning-2026-11-11', at: nov(11, 9), body: 'Day 1 of 4 · 3 × 20 reps' },
      { ...morning, id: 'morning-2026-11-13', at: nov(13, 9), body: 'Day 3 of 4 · 3 × 20 reps' },
      { ...morning, id: 'morning-2026-11-14', at: nov(14, 9), body: 'Day 4 of 4 · 3 × 20 reps' },
      {
        id: 'away-2026-11-18',
        at: nov(18, 9),
        channel: 'reminders',
        title: "It's been a week",
        body: 'Your challenges are waiting.',
        url: '/',
      },
    ]);
  });

  it('gives an upcoming run its first reminder on its start day', () => {
    create(challenge('Squats', 3), undefined, '2026-11-13');
    expect(planned()[0]).toMatchObject({
      id: 'morning-2026-11-13',
      at: nov(13, 9),
      body: 'Day 1 of 3 · 3 × 20 reps',
    });
    expect(ids()).toEqual([
      'morning-2026-11-13',
      'morning-2026-11-14',
      'morning-2026-11-15',
      'away-2026-11-18',
    ]);
  });

  it('sends one notification for several runs on the same morning', () => {
    create(challenge('Push-ups', 2, undefined, 'pushup'));
    arena('a', 'Arena squats', 2);
    const mornings = planned().filter(({ id }) => id.startsWith('morning-2026-11-11'));
    expect(mornings).toEqual([
      {
        id: 'morning-2026-11-11',
        at: nov(11, 9),
        channel: 'reminders',
        title: '2 workouts today',
        body: 'Push-ups and Arena squats',
        url: '/',
      },
    ]);
  });

  it('drops the week-away nudge when that morning is a training day', () => {
    create(challenge('Squats', 8));
    expect(ids()).toEqual([
      'morning-2026-11-11',
      'morning-2026-11-12',
      'morning-2026-11-13',
      'morning-2026-11-14',
      'morning-2026-11-15',
      'morning-2026-11-16',
      'morning-2026-11-17',
    ]);
  });

  it('keeps 09:00 across the spring clock change', () => {
    vi.setSystemTime(new Date('2027-03-25T08:00:00+02:00'));
    create(challenge('Squats', 7));
    expect(planned().map(({ at }) => new Date(at).toISOString())).toEqual([
      '2027-03-25T07:00:00.000Z',
      '2027-03-26T07:00:00.000Z',
      '2027-03-27T07:00:00.000Z',
      '2027-03-28T06:00:00.000Z',
      '2027-03-29T06:00:00.000Z',
      '2027-03-30T06:00:00.000Z',
      '2027-03-31T06:00:00.000Z',
      '2027-04-01T06:00:00.000Z',
    ]);
  });

  it('keeps the away nudges on free days, asking for a new challenge when nothing runs', () => {
    expect(planned()).toEqual([
      {
        id: 'away-2026-11-14',
        at: nov(14, 9),
        channel: 'reminders',
        title: "It's been a few days",
        body: 'Pick a new challenge and start today.',
        url: '/',
      },
      {
        id: 'away-2026-11-18',
        at: nov(18, 9),
        channel: 'reminders',
        title: "It's been a week",
        body: 'Pick a new challenge and start today.',
        url: '/',
      },
    ]);
  });
});

describe('arena last call', () => {
  it('comes for an arena and not for a plain challenge', () => {
    create(challenge('Push-ups', 2, undefined, 'pushup'));
    arena('a', 'Arena squats', 2);
    expect(planned().filter(({ channel }) => channel === 'arenas')).toEqual([
      {
        id: 'last-call-a-2026-11-11',
        at: nov(11, 21),
        channel: 'arenas',
        title: 'Arena squats',
        body: "Today's workout isn't done yet. Miss it and you're out.",
        url: '/arena/a',
      },
    ]);
  });

  it("still comes after 09:00 when today's morning is gone, until 21:00", () => {
    arena('a', 'Arena squats', 2);
    vi.setSystemTime(new Date(2026, 10, 11, 12));
    expect(ids()).toEqual(['last-call-a-2026-11-11', 'away-2026-11-14', 'away-2026-11-18']);
    vi.setSystemTime(new Date(2026, 10, 11, 21, 30));
    expect(ids()).toEqual(['away-2026-11-14', 'away-2026-11-18']);
  });

  it("drops today's morning and last call once today is done", () => {
    arena('a', 'Arena squats', 2);
    const [{ runId }] = running();
    trainToday(runId);
    expect(ids()).toEqual([
      'morning-2026-11-12',
      'last-call-a-2026-11-12',
      'away-2026-11-14',
      'away-2026-11-18',
    ]);
  });
});

describe('runs a miss ends', () => {
  it('reminds an arena only through its next workout that is not done', () => {
    arena('a', 'Arena squats', 5);
    expect(ids()).toEqual([
      'morning-2026-11-11',
      'last-call-a-2026-11-11',
      'away-2026-11-14',
      'away-2026-11-18',
    ]);
    const [{ runId }] = running();
    trainToday(runId);
    expect(ids()).toEqual([
      'morning-2026-11-12',
      'last-call-a-2026-11-12',
      'away-2026-11-14',
      'away-2026-11-18',
    ]);
  });

  it('plans nothing for an arena with a missed day, which the server will end', () => {
    arena('a', 'Arena squats', 5);
    create(challenge('Push-ups', 5, undefined, 'pushup'));
    vi.setSystemTime(new Date(2026, 10, 13, 8));
    expect(planned().map(({ id, title }) => [id, title])).toEqual([
      ['morning-2026-11-13', 'Push-ups'],
      ['morning-2026-11-14', 'Push-ups'],
      ['morning-2026-11-15', 'Push-ups'],
      ['away-2026-11-16', "It's been a few days"],
      ['away-2026-11-20', "It's been a week"],
    ]);
  });

  it('stops a restart-on-miss challenge the same way, and keeps a plain one going', () => {
    create({ ...challenge('Squats', 5), restartOnMiss: true });
    expect(ids()).toEqual(['morning-2026-11-11', 'away-2026-11-14', 'away-2026-11-18']);
    db().delete(schema.runs).run();
    create(challenge('Push-ups', 5, undefined, 'pushup'));
    expect(ids()).toEqual([
      'morning-2026-11-11',
      'morning-2026-11-12',
      'morning-2026-11-13',
      'morning-2026-11-14',
      'morning-2026-11-15',
      'away-2026-11-18',
    ]);
  });
});
