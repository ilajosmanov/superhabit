import { afterEach, beforeAll, beforeEach, expect, it, onTestFinished, vi } from 'vite-plus/test';
import { createActor } from 'xstate';

import { today } from '@/lib/day';
import { db, migrateDatabase } from '@/storage/__fixtures__/database';
import * as schema from '@/storage/schema';
import { modules } from '@/workout/__fixtures__/session';
import { defineChallenge, reps } from '@/workout/plan/plan';

type Request = { identifier: string; content: { data: { url: string } } };
type Response = { notification: { date: number; request: Request } };

const phone = vi.hoisted(
  (): {
    granted: boolean;
    kept: Map<string, string>;
    canAskAgain: boolean;
    settingsOpened: number;
    pending: Map<string, unknown>;
    failing: Set<string>;
    keepsFailed: boolean;
    slowList: number;
    last: Response | null;
    tapped: Set<(response: Response) => void>;
    foreground: Set<(state: string) => void>;
  } => ({
    granted: false,
    kept: new Map(),
    canAskAgain: true,
    settingsOpened: 0,
    pending: new Map(),
    failing: new Set(),
    keepsFailed: false,
    slowList: 0,
    last: null,
    tapped: new Set(),
    foreground: new Set(),
  }),
);

vi.mock('expo-notifications', () => ({
  AndroidImportance: { DEFAULT: 3, HIGH: 4 },
  SchedulableTriggerInputTypes: { DATE: 'date' },
  setNotificationChannelAsync: async () => null,
  getPermissionsAsync: async () => ({
    granted: phone.granted,
    status: phone.granted ? 'granted' : 'denied',
    canAskAgain: phone.canAskAgain,
  }),
  requestPermissionsAsync: async () => {
    phone.granted = true;
    return { granted: true, canAskAgain: true };
  },
  getAllScheduledNotificationsAsync: async () => {
    const listed = [...phone.pending.values()];
    vi.setSystemTime(Date.now() + phone.slowList);
    return listed;
  },
  cancelScheduledNotificationAsync: async (identifier: string) => {
    phone.pending.delete(identifier);
  },
  scheduleNotificationAsync: async (request: { identifier: string }) => {
    if (phone.failing.has(request.identifier) && !phone.keepsFailed)
      throw new Error('alarm limit reached');
    phone.pending.set(request.identifier, request);
    if (phone.failing.has(request.identifier)) throw new Error('alarm not registered');
    return request.identifier;
  },
  setNotificationHandler: () => {},
  addNotificationResponseReceivedListener: (listener: (response: Response) => void) => {
    phone.tapped.add(listener);
    return { remove: () => phone.tapped.delete(listener) };
  },
  getLastNotificationResponse: () => phone.last,
  clearLastNotificationResponse: () => {
    phone.last = null;
  },
}));
vi.mock('expo-sqlite/kv-store', () => ({
  default: {
    getItemSync: (key: string) => phone.kept.get(key) ?? null,
    setItemSync: (key: string, value: string) => phone.kept.set(key, value),
  },
}));
vi.mock('react-native', () => ({
  AppState: {
    addEventListener: (_: string, listener: (state: string) => void) => {
      phone.foreground.add(listener);
      return { remove: () => phone.foreground.delete(listener) };
    },
  },
  Linking: {
    openSettings: async () => {
      phone.settingsOpened += 1;
    },
  },
}));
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

const { create, keepArenaRuns, leaveArena } = await import('./library');
const { transact } = await import('@/storage/changes');
const { librarySnapshot } = await import('./library-snapshot');
const { askToNotify, changeReminders } = await import('./notifications');
const { keepReminders } = await import('./reminders-live');
const { replanReminders } = await import('./replans');
const { logSet, saveWorkout, workoutStart } = await import('@/workout/store');

const challenge = (name: string, days: number) =>
  defineChallenge({
    name,
    days,
    restartOnMiss: false,
    dailyTotal: false,
    parts: [{ steps: [{ exercise: 'squat', goal: reps(20) }], rounds: 3 }],
  });

const pending = () => [...phone.pending.keys()].sort();

const ends = new Map<string, string>();

function keep() {
  const snapshot = createActor(librarySnapshot).start();
  const router = { navigate: vi.fn(), dismissTo: vi.fn(), canDismiss: () => false };
  const screen = { name: '(tabs)' };
  const navigation = { getCurrentRoute: () => screen };
  const reminders = createActor(keepReminders, {
    input: { snapshot, arenaEnds: () => ends, router, navigation },
  }).start();
  onTestFinished(() => {
    reminders.stop();
    snapshot.stop();
  });
  return { reminders, router, screen };
}

const tap = (response: Response) => {
  for (const listener of phone.tapped) listener(response);
};

function targetOf(challengeId: string) {
  const run = db().query.runs.findFirst({ where: { challengeId } }).sync();
  const version = db().query.challengeVersions.findFirst({ where: { challengeId } }).sync();
  if (!run || !version) throw new Error(`${challengeId} is not running`);
  return { runId: run.id, versionId: version.id };
}

const squats = (workoutId: string, round: number) => ({
  id: crypto.randomUUID(),
  workoutId,
  planStep: round - 1,
  counterVersion: '1.0.0',
  exercise: 'squat' as const,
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

function train(challengeId: string, rounds = 1) {
  const workoutId = crypto.randomUUID();
  const workout = workoutStart(workoutId, targetOf(challengeId), new Date());
  for (let round = 1; round <= rounds; round++) logSet(workout, squats(workoutId, round));
  return workoutId;
}

const arenaChallenge = (arenaId: string) => {
  const run = db()
    .query.runs.findFirst({ where: { groupChallengeId: arenaId } })
    .sync();
  if (!run) throw new Error(`no run in arena ${arenaId}`);
  return run.challengeId;
};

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
  Object.assign(phone, {
    granted: true,
    canAskAgain: true,
    settingsOpened: 0,
    keepsFailed: false,
    slowList: 0,
    last: null,
  });
  phone.pending.clear();
  phone.kept.clear();
  ends.clear();
  phone.failing.clear();
});
afterEach(() => vi.useRealTimers());

it('schedules the plan as soon as Start gets a yes, with no trip to the background', async () => {
  phone.granted = false;
  keep();
  create(challenge('Squats', 2));
  await vi.advanceTimersByTimeAsync(1_000);
  expect(pending()).toEqual([]);
  askToNotify();
  await vi.waitFor(() =>
    expect(pending()).toEqual([
      'away-2026-11-14',
      'away-2026-11-18',
      'morning-2026-11-11',
      'morning-2026-11-12',
    ]),
  );
});

it('asks from Profile on a fresh Android install, which reports denied, and opens settings once asked', async () => {
  phone.granted = false;
  keep();
  create(challenge('Squats', 2));
  await vi.advanceTimersByTimeAsync(1_000);
  changeReminders();
  await vi.waitFor(() => expect(pending()).toContain('morning-2026-11-12'));
  expect(phone.settingsOpened).toBe(0);
  phone.granted = false;
  changeReminders();
  await vi.waitFor(() => expect(phone.settingsOpened).toBe(1));
});

it.each([
  ['iOS', false],
  ['Android, which lists it as pending anyway', true],
])(
  'schedules a refused reminder on the next foreground the same day (%s)',
  async (_, keepsFailed) => {
    create(challenge('Squats', 2));
    phone.keepsFailed = keepsFailed;
    phone.failing.add('morning-2026-11-12');
    keep();
    await vi.advanceTimersByTimeAsync(1_000);
    expect(pending()).toEqual(['away-2026-11-14', 'away-2026-11-18', 'morning-2026-11-11']);
    phone.failing.clear();
    for (const listener of phone.foreground) listener('active');
    await vi.advanceTimersByTimeAsync(1_000);
    expect(pending()).toEqual([
      'away-2026-11-14',
      'away-2026-11-18',
      'morning-2026-11-11',
      'morning-2026-11-12',
    ]);
  },
);

it('opens a launch tap once, though it comes both cached and through the listener', () => {
  const launch: Response = {
    notification: {
      date: new Date(2026, 10, 11, 21).getTime(),
      request: { identifier: 'last-call-a-2026-11-11', content: { data: { url: '/arena/a' } } },
    },
  };
  phone.last = launch;
  const first = keep();
  first.reminders.send({ type: 'ready' });
  tap(launch);
  expect(first.router.navigate.mock.calls).toEqual([['/arena/a']]);
  first.reminders.stop();
  const second = keep();
  second.reminders.send({ type: 'ready' });
  tap(launch);
  expect(second.router.navigate).not.toHaveBeenCalled();
});

it("plans an endless arena's next round as soon as the arena list says it goes on", async () => {
  keepArenaRuns([{ arenaId: 'a', startsOn: today(), challenge: challenge('Arena squats', 1) }]);
  saveWorkout(train(arenaChallenge('a'), 3));
  keep();
  await vi.advanceTimersByTimeAsync(1_000);
  expect(pending()).not.toContain('last-call-a-2026-11-12');
  ends.set('a', '2026-12-08');
  replanReminders();
  await vi.waitFor(() => expect(pending()).toContain('last-call-a-2026-11-12'));
});

it('drops the last call of an arena the refresh removes you from while you train', async () => {
  const pushups = create(challenge('Push-ups', 2)) ?? '';
  keepArenaRuns([{ arenaId: 'a', startsOn: today(), challenge: challenge('Arena squats', 3) }]);
  keep();
  await vi.waitFor(() => expect(pending()).toContain('last-call-a-2026-11-11'));
  train(pushups);
  leaveArena('a');
  await vi.advanceTimersByTimeAsync(1_000);
  expect(pending()).not.toContain('last-call-a-2026-11-11');
});

it('drops the last call when a synced workout finishes the arena day while you train', async () => {
  const pushups = create(challenge('Push-ups', 2)) ?? '';
  keepArenaRuns([{ arenaId: 'a', startsOn: today(), challenge: challenge('Arena squats', 3) }]);
  keep();
  await vi.waitFor(() => expect(pending()).toContain('last-call-a-2026-11-11'));
  train(pushups);
  await vi.advanceTimersByTimeAsync(1_000);
  const workoutId = crypto.randomUUID();
  transact((tx) => {
    tx.insert(schema.workouts)
      .values({
        ...workoutStart(workoutId, targetOf(arenaChallenge('a')), new Date()),
        status: 'done',
        endedAt: Date.now(),
      })
      .run();
    tx.insert(schema.sets)
      .values([1, 2, 3].map((round) => squats(workoutId, round)))
      .run();
  });
  await vi.advanceTimersByTimeAsync(1_000);
  expect(pending()).not.toContain('last-call-a-2026-11-11');
});

it('leaves the workout screen where it is when a reminder is tapped before the first set', () => {
  create(challenge('Push-ups', 2));
  const { reminders, router, screen } = keep();
  router.canDismiss = () => true;
  screen.name = 'workout/[id]';
  reminders.send({ type: 'ready' });
  tap({
    notification: {
      date: new Date(2026, 10, 11, 9).getTime(),
      request: { identifier: 'morning-2026-11-11', content: { data: { url: '/' } } },
    },
  });
  expect(router.dismissTo).not.toHaveBeenCalled();
  expect(router.navigate).not.toHaveBeenCalled();
});

it('keeps a reminder whose text changes seconds before it goes off', async () => {
  const pushups = create(challenge('Push-ups', 2)) ?? '';
  create(challenge('Squats', 2));
  keep();
  await vi.waitFor(() => expect(pending()).toContain('morning-2026-11-11'));
  vi.setSystemTime(new Date(2026, 10, 11, 8, 59, 57));
  saveWorkout(train(pushups, 3));
  await vi.advanceTimersByTimeAsync(1_000);
  expect(pending()).toContain('morning-2026-11-11');
});

it('keeps a reminder that comes due while the replan waits for the pending list', async () => {
  const pushups = create(challenge('Push-ups', 2)) ?? '';
  create(challenge('Squats', 2));
  keep();
  await vi.waitFor(() => expect(pending()).toContain('morning-2026-11-11'));
  vi.setSystemTime(new Date(2026, 10, 11, 8, 59, 53));
  const workoutId = train(pushups, 3);
  await vi.advanceTimersByTimeAsync(1_000);
  const scheduled = phone.pending.get('morning-2026-11-11');
  phone.slowList = 5_900;
  saveWorkout(workoutId);
  await vi.advanceTimersByTimeAsync(0);
  expect(phone.pending.get('morning-2026-11-11')).toBe(scheduled);
});

it('replaces a far-off reminder whose new time is seconds away, like 09:00 after flying east', async () => {
  create(challenge('Squats', 2));
  keep();
  await vi.waitFor(() => expect(pending()).toContain('morning-2026-11-11'));
  phone.pending.set('morning-2026-11-11', {
    identifier: 'morning-2026-11-11',
    content: { data: { url: '/', at: new Date(2026, 10, 11, 11).getTime() } },
  });
  vi.setSystemTime(new Date(2026, 10, 11, 8, 59, 57));
  for (const listener of phone.foreground) listener('active');
  await vi.advanceTimersByTimeAsync(1_000);
  expect(pending()).not.toContain('morning-2026-11-11');
});
