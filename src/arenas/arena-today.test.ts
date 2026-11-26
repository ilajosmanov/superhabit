import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vite-plus/test';

import { arenaChallenge } from './arena-view';
import { keepArenaRuns, seed } from '@/challenges/library';
import { yourRuns, type Library } from '@/challenges/library-view';
import { homeShows, todayPlan } from '@/challenges/today-plan';
import { addDays, today } from '@/lib/day';
import { db, migrateDatabase } from '@/storage/__fixtures__/database';
import * as schema from '@/storage/schema';
import { modules } from '@/workout/__fixtures__/session';
import { readSets } from '@/workout/plan/logged-set';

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

const PLAN = [{ steps: [{ exercise: 'squat', goal: { type: 'reps', n: 10 } }], rounds: 1 }];

function playing(arenaId: string, startsOn: string, days: number) {
  const challenge = arenaChallenge({ name: arenaId, plan: PLAN, days, dailyTotal: false });
  if (!challenge) throw new Error('the plan should run as an arena');
  keepArenaRuns([{ arenaId, startsOn, challenge }]);
}

const home = () => todayPlan(yourRuns(library(), today()), today());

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
afterEach(() => vi.useRealTimers());

describe('an arena on Home', () => {
  it('shows nothing planned for an arena that starts later this month, and tomorrow the day before', () => {
    playing('later', addDays(today(), 5), 7);
    expect(home()).toMatchObject({ rows: [], tomorrow: null });
    expect(homeShows(home())).toBe('nothing');
    vi.setSystemTime(new Date(2026, 10, 15, 12));
    expect(home().tomorrow).toEqual({ exercises: ['squat'], sets: 1 });
    expect(homeShows(home())).toBe('tomorrow');
  });

  it('runs a repeating arena one challenge cycle at a time, the next cycle replacing the last', () => {
    playing('forever', addDays(today(), -9), 7);
    playing('forever', addDays(today(), -2), 7);
    expect(home().rows).toMatchObject([{ day: 3, days: 7 }]);
    playing('forever', addDays(today(), -9), 7);
    expect(home().rows).toMatchObject([{ day: 3, days: 7 }]);
  });
});
