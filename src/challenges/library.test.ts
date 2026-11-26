import { readSets } from '@/workout/plan/logged-set';
import { modules } from '@/workout/__fixtures__/session';
import { eq, sql } from 'drizzle-orm';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vite-plus/test';

import { restDays } from './rest-days';
import { archive, create, edit, join, keepArenaRuns, leave, leaveArena, seed } from './library';
import {
  arenaRun,
  catalog,
  challengePage,
  dayLog,
  sessionChallenge,
  yourRuns,
  readVersion,
  type Library,
} from './library-view';
import { OURS, SUGGESTED_CHALLENGES, SUGGESTED_HISTORY } from './suggested';
import { todayPlan } from './today-plan';
import { db, migrateDatabase } from '@/storage/__fixtures__/database';
import * as schema from '@/storage/schema';
import { weeklySchedule } from '@/workout/plan/schedule';
import { aliveDays, streak } from '@/streak/streak';
import { addDays, today } from '@/lib/day';
import { logSet, saveWorkout, workoutStart } from '@/workout/store';
import { defineChallenge, readChallengePlan, reps, type Challenge } from '@/workout/plan/plan';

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
const outbox = () =>
  db()
    .select()
    .from(schema.outbox)
    .all()
    .map(({ entity, entityId, op, payload }) => ({ entity, entityId, op, payload }));

function theirs(id: string, plan: unknown) {
  db()
    .insert(schema.challenges)
    .values({ id, owner: OURS, visibility: 'public', currentVersionId: `${id}-1` })
    .run();
  addVersion(id, `${id}-1`, plan);
}
function addVersion(challengeId: string, id: string, plan: unknown) {
  db()
    .insert(schema.challengeVersions)
    .values({
      id,
      challengeId,
      number: 1,
      name: 'Their',
      days: 21,
      dailyTotal: false,
      restartOnMiss: false,
      plan,
      createdAt: 0,
    })
    .run();
}
const NEWER = [{ steps: [{ exercise: 'handstand', goal: { type: 'reps', n: 5 } }], rounds: 1 }];

const squats = (days: number) =>
  defineChallenge({
    name: 'Squats',
    days,
    restartOnMiss: false,
    dailyTotal: false,
    parts: [{ steps: [{ exercise: 'squat', goal: reps(20) }], rounds: 1 }],
  });
const [floor] = SUGGESTED_CHALLENGES;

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

describe('seed', () => {
  it('restores a run pinned to the pre-calendar suggestion without changing its daily obligations', () => {
    const old = SUGGESTED_HISTORY.find((entry) => entry.id === floor.id);
    if (!old) throw new Error('missing previous floor circuit');
    db()
      .insert(schema.runs)
      .values({
        id: 'restored',
        challengeId: floor.id,
        pinnedVersionId: old.versionId,
        startedOn: today(),
      })
      .run();
    const tomorrow = addDays(today(), 1);
    expect(challengePage(library(), floor.id, tomorrow, 'restored')?.challenge).toMatchObject(
      old.challenge,
    );
    expect(challengePage(library(), floor.id, tomorrow, 'restored')?.guidance).toBeUndefined();
    expect(restDays(library(), tomorrow)).toEqual([]);
    expect(sessionChallenge(library(), 'restored', tomorrow).challenge).not.toBeNull();
  });
  it('stores every suggested challenge so this app can read it back, and changes nothing the second time', () => {
    const { challenges, versions } = library();
    expect(challenges.map(({ id }) => id)).toEqual(SUGGESTED_CHALLENGES.map(({ id }) => id));
    for (const { id, versionId, challenge } of SUGGESTED_CHALLENGES) {
      const version = versions.find((v) => v.id === versionId);
      expect(version?.challengeId).toBe(id);
      expect(readChallengePlan(version?.plan, challenge.days, challenge.dailyTotal)).toEqual({
        parts: challenge.parts,
        ...(challenge.schedule && { schedule: challenge.schedule }),
      });
    }

    seed();

    expect(library().challenges).toEqual(challenges);
    expect(library().versions).toEqual(versions);
    expect(outbox()).toEqual([]);
  });

  it('adds a changed suggestion as a new current version; a run pinned to the old one keeps it', () => {
    const before = library().versions.filter((v) => v.challengeId === floor.id);
    const pinned = join(floor.id);
    const original = { ...floor };
    Object.assign(floor, {
      versionId: 'floor-v2',
      challenge: { ...floor.challenge, days: 21, schedule: weeklySchedule(21) },
    });
    try {
      seed();
    } finally {
      Object.assign(floor, original);
    }

    const { versions, challenges } = library();
    const after = versions.filter((v) => v.challengeId === floor.id);
    expect(after.slice(0, -1)).toEqual(before);
    expect(after.at(-1)).toMatchObject({ id: 'floor-v2', number: before.length + 1 });
    expect(challenges.find((c) => c.id === floor.id)?.currentVersionId).toBe('floor-v2');
    const [run] = yourRuns(library(), today());
    expect(run.runId).toBe(pinned);
    expect(run.challenge).toMatchObject({ id: floor.versionId, days: 14 });
    expect(challengePage(library(), floor.id, today())?.joined?.run.days).toBe(14);
  });
});

describe('scheduled recovery', () => {
  const scheduled = (): Challenge => ({ ...squats(7), schedule: weeklySchedule(7) });
  const moveTo = (day: string) => vi.setSystemTime(new Date(`${day}T12:00:00`));

  it('keeps the personal streak with any counted workout while tracking each challenge separately', () => {
    create(scheduled());
    pushups(null, null, 1);
    const personal = (day: string) => {
      const data = library();
      return streak(aliveDays(data.workouts, data.sets), day, false, restDays(data, day));
    };
    expect(personal('2026-11-12')).toMatchObject({ current: 1, status: 'rest' });
    const dailyId = create(squats(7)) ?? '';
    expect(personal('2026-11-13')).toMatchObject({ current: 0, status: 'slipped' });
    pushups(null, null, 1, new Date('2026-11-12T12:00:00'));
    expect(personal('2026-11-13')).toMatchObject({ current: 2, status: 'atRisk' });
    expect(challengePage(library(), dailyId, '2026-11-13')?.joined?.run.progress).toEqual([
      0, 0, 0,
    ]);
  });

  it('uses the latest workout zone for archive dates after travel, preserving the recovery bridge', () => {
    create(scheduled());
    const dailyId = create(squats(7)) ?? '';
    pushups(null, null, 1, new Date('2026-11-11T12:00:00Z'));
    db().update(schema.workouts).set({ tz: 'Pacific/Honolulu' }).run();
    vi.setSystemTime(new Date('2026-11-12T00:30:00Z'));
    archive(dailyId);
    const data = library();
    expect(restDays(data, '2026-11-12')).toContain('2026-11-12');
    const [saved] = data.workouts;
    const opened = { ...saved, id: 'open', status: 'open' as const, tz: 'Europe/Tallinn' };
    expect(
      restDays(
        { ...data, workouts: [...data.workouts, { ...opened, startedAt: Date.now() }] },
        '2026-11-12',
      ),
    ).toContain('2026-11-12');
    const twin = { ...saved, id: `${saved.id}~`, tz: 'Europe/Tallinn' };
    for (const workouts of [
      [saved, twin],
      [twin, saved],
    ])
      expect(restDays({ ...data, workouts }, '2026-11-12')).not.toContain('2026-11-12');
    expect(
      streak(
        aliveDays(data.workouts, data.sets),
        '2026-11-13',
        false,
        restDays(data, '2026-11-13'),
      ),
    ).toMatchObject({ current: 1, status: 'atRisk' });
  });

  it('applies a longer edited version on its publication day in the latest workout zone', () => {
    moveTo('2026-11-10');
    create(scheduled());
    const dailyId = create(squats(1)) ?? '';
    pushups(null, null, 1);
    db().update(schema.workouts).set({ tz: 'Pacific/Honolulu' }).run();
    vi.setSystemTime(new Date('2026-11-12T00:30:00Z'));
    edit(dailyId, squats(7));
    expect(restDays(library(), '2026-11-12')).not.toContain('2026-11-11');
  });

  it('uses UTC for a corrupt workout zone and the phone zone when there is no workout', () => {
    create(scheduled());
    const dailyId = create(squats(7)) ?? '';
    pushups(null, null, 1);
    db().update(schema.workouts).set({ tz: 'Invalid/Zone' }).run();
    vi.setSystemTime(new Date('2026-11-11T22:30:00Z'));
    archive(dailyId);
    const data = library();
    expect(restDays(data, '2026-11-12')).toContain('2026-11-12');
    expect(restDays({ ...data, workouts: [] }, '2026-11-12')).not.toContain('2026-11-12');
  });

  it('pins a custom calendar, shows rest in the run, and prevents starting a workout on rest', () => {
    const id = create(scheduled()) ?? '';
    const [run] = library().runs;
    expect(run.pinnedVersionId).not.toBeNull();
    expect(sessionChallenge(library(), run.id, '2026-11-11').challenge).not.toBeNull();
    const page = challengePage(library(), id, '2026-11-12');
    expect(page?.joined?.run).toMatchObject({ day: 2, restDays: [1, 3, 5, 6], progress: [0, 0] });
    expect(page?.editable).toBe(true);
    expect(sessionChallenge(library(), run.id, '2026-11-12').challenge).toBeNull();
    expect(restDays(library(), '2026-11-12', readVersion)).toEqual(['2026-11-12']);
    expect(sessionChallenge(library(), run.id, '2026-11-13').challenge).not.toBeNull();
    expect(sessionChallenge(library(), run.id, '2026-11-18').challenge).toBeNull();
    expect(outbox().find((row) => row.op === 'create')?.payload).toMatchObject({
      version: {
        plan: {
          type: 'scheduled',
          schedule: ['training', 'rest', 'training', 'rest', 'training', 'rest', 'rest'],
        },
      },
    });
  });

  it('waits for a run that starts later: nothing due before its first day, then day 1', () => {
    const start = addDays(today(), 3);
    create(squats(7), undefined, start);
    const [run] = library().runs;
    expect(run.startedOn).toBe(start);
    const [waiting] = yourRuns(library(), today());
    expect(waiting.challenge && waiting.run).toMatchObject({ day: 0, startsIn: 3 });
    expect(todayPlan([waiting]).rows).toEqual([]);
    expect(sessionChallenge(library(), run.id, today()).challenge).toBeNull();
    const [started] = yourRuns(library(), start);
    expect(started.challenge && started.run).toMatchObject({ day: 1 });
    expect(started.challenge && started.run.startsIn).toBeUndefined();
    expect(sessionChallenge(library(), run.id, start).challenge).not.toBeNull();
  });

  it('requires every active challenge to rest, including two overlapping schedules', () => {
    create(scheduled());
    create({ ...squats(7), schedule: weeklySchedule(7, [1, 4]) });
    expect(restDays(library(), '2026-11-18')).toEqual(['2026-11-12', '2026-11-16', '2026-11-17']);
  });

  it.each(['leave', 'archive'] as const)(
    'keeps a daily obligation in history after %s, including the closing date',
    (action) => {
      create(scheduled());
      const dailyId = create(squats(7)) ?? '';
      const daily = library().runs.find((run) => run.challengeId === dailyId);
      if (!daily) throw new Error('missing daily run');
      expect(restDays(library(), '2026-11-12')).toEqual([]);
      moveTo('2026-11-12');
      if (action === 'leave') leave(daily.id, null);
      else archive(dailyId);
      expect(restDays(library(), '2026-11-14')).toEqual(['2026-11-14']);
    },
  );

  it('preserves a pinned schedule after editing and leaving; no rest credit after the run ends', () => {
    const id = create(scheduled()) ?? '';
    const [run] = library().runs;
    moveTo('2026-11-13');
    edit(id, { ...squats(7), schedule: weeklySchedule(7, [1, 2, 3, 4, 5, 6, 7]) });
    expect(restDays(library(), '2026-11-14')).toEqual(['2026-11-12', '2026-11-14']);
    leave(run.id, null);
    expect(restDays(library(), '2026-11-18')).toEqual(['2026-11-12']);
  });

  it('does not rewrite old misses when an unpinned daily challenge is shortened later', () => {
    create(scheduled());
    const dailyId = create(squats(7)) ?? '';
    moveTo('2026-11-13');
    edit(dailyId, squats(1));
    expect(restDays(library(), '2026-11-14')).toEqual(['2026-11-14']);
    expect(edit(dailyId, scheduled())).toBeNull();
    expect(restDays(library(), '2026-11-14')).toEqual(['2026-11-14']);
  });

  it('resumes an unpinned obligation at a later extension without filling the finished gap', () => {
    create(scheduled());
    const dailyId = create(squats(1)) ?? '';
    moveTo('2026-11-14');
    edit(dailyId, squats(7));
    expect(restDays(library(), '2026-11-17')).toEqual(['2026-11-12']);
  });

  it('does not grant rest when an active synced run has an unreadable plan', () => {
    create(scheduled());
    theirs('future', NEWER);
    db()
      .insert(schema.runs)
      .values({
        id: 'unknown-run',
        challengeId: 'future',
        pinnedVersionId: 'future-1',
        startedOn: today(),
      })
      .run();
    expect(restDays(library(), '2026-11-12')).toEqual([]);
  });
});

describe('writes', () => {
  it('archives all runs permanently while keeping the challenge details and workout history', () => {
    const id =
      create({
        ...squats(21),
        name: 'Morning push-ups',
        parts: [{ steps: [{ exercise: 'pushup', goal: reps(20) }], rounds: 1 }],
      }) ?? '';
    const [{ runId }] = yourRuns(library(), today());
    const other = join(id) ?? '';
    const versionId = library().challenges.find((c) => c.id === id)?.currentVersionId ?? '';
    pushups(runId, versionId, 20, new Date(), reps(20));
    const history = library();

    expect(archive(id)).toBe(id);

    expect(yourRuns(library(), today())).toEqual([]);
    expect(catalog(library(), []).some((entry) => entry.id === id)).toBe(false);
    expect(challengePage(library(), id, today(), runId)).toMatchObject({
      name: 'Morning push-ups',
      archived: true,
      archivable: false,
      editable: false,
      challenge: { id: versionId, days: 21 },
      joined: null,
      runId: null,
      status: 'ARCHIVED',
    });
    for (const run of [runId, other]) {
      expect(sessionChallenge(library(), run, today()).challenge).toBeNull();
    }
    expect(library()).toMatchObject({
      runs: history.runs,
      workouts: history.workouts,
      sets: history.sets,
      versions: history.versions,
    });
    expect(dayLog(library(), today(), today())).toMatchObject([
      { name: 'Morning push-ups', reps: 20, runDay: { number: 1, of: 21 }, free: false },
    ]);
    expect(outbox().at(-1)).toMatchObject({
      entity: 'challenge',
      entityId: id,
      op: 'archive',
      payload: { retiredAt: Date.now() },
    });

    const kept = library();
    const queued = outbox();
    expect(join(id)).toBeNull();
    expect(edit(id, squats(30))).toBeNull();
    vi.setSystemTime(new Date(2026, 10, 12, 12));
    expect(archive(id)).toBe(id);
    expect(library()).toEqual(kept);
    expect(outbox()).toEqual(queued);
  });

  it('runs a challenge twice side by side, each with its own page, and leaves the one you pick', () => {
    const first = join(floor.id) ?? '';
    const second = join(floor.id) ?? '';
    expect(yourRuns(library(), today()).map(({ runId }) => runId)).toEqual([first, second]);
    expect(challengePage(library(), floor.id, today(), first)?.runId).toBe(first);
    expect(challengePage(library(), floor.id, today(), second)?.runId).toBe(second);

    leave(first, null);

    expect(yourRuns(library(), today()).map(({ runId }) => runId)).toEqual([second]);
    expect(challengePage(library(), floor.id, today(), first)?.runId).toBeNull();
    expect(challengePage(library(), floor.id, today())?.runId).toBe(second);
    expect(library().runs.find(({ id }) => id === first)).toMatchObject({
      endedOn: today(),
      endReason: 'left',
    });
  });

  it("marks a challenge the coach made as from the coach, in yours and today's plan, after an edit too", () => {
    const yoursId = create(squats(21)) ?? '';
    const coachId = create({ ...squats(30), name: 'Coach squats' }, 'coach') ?? '';
    edit(coachId, { ...squats(30), name: 'Coach squats' });

    const origins = () =>
      Object.fromEntries(
        yourRuns(library(), today()).map((entry) => [
          entry.challengeId,
          entry.challenge && entry.origin,
        ]),
      );
    expect(origins()).toEqual({ [yoursId]: null, [coachId]: 'coach' });
    expect(todayPlan(yourRuns(library(), today())).rows.map((row) => row.origin)).toEqual([
      null,
      'coach',
    ]);
    expect(
      outbox()
        .filter((row) => row.op === 'create')
        .map(({ entityId, payload }) => [entityId, payload]),
    ).toEqual([
      [yoursId, expect.objectContaining({ origin: null })],
      [coachId, expect.objectContaining({ origin: 'coach' })],
    ]);
  });

  it('keeps a challenge you made in the catalog once you leave it, to join again', () => {
    const id = create(squats(21)) ?? '';
    const [{ runId }] = yourRuns(library(), today());
    expect(catalog(library(), yourRuns(library(), today())).map((entry) => entry.id)).not.toContain(
      id,
    );

    leave(runId, null);

    const listed = catalog(library(), yourRuns(library(), today())).map((entry) => entry.id);
    expect(listed.at(-1)).toBe(id);
    expect(challengePage(library(), id, today())).toMatchObject({ joined: null, ranBefore: true });
    const again = join(id) ?? '';
    expect(yourRuns(library(), today()).map((entry) => entry.runId)).toEqual([again]);
  });

  it('makes your edit current, and your run follows it unpinned', () => {
    const id = create(squats(21)) ?? '';
    const versionId = edit(id, squats(30));

    const [run] = yourRuns(library(), today());
    expect(run.challengeId).toBe(id);
    expect(run.challenge).toMatchObject({ id: versionId, days: 30 });
    expect(library().runs[0].pinnedVersionId).toBeNull();
    expect(
      library()
        .versions.filter((v) => v.challengeId === id)
        .map((v) => v.number),
    ).toEqual([1, 2]);
  });

  it('keeps a challenge yours after its account id changes without rewriting its owner', () => {
    const id = create(squats(21)) ?? '';
    db()
      .update(schema.challenges)
      .set({ owner: 'previous-account' })
      .where(eq(schema.challenges.id, id))
      .run();
    const runId = library().runs[0].id;
    leave(runId, null);
    expect(catalog(library(), yourRuns(library(), today())).at(-1)?.id).toBe(id);
    expect(challengePage(library(), id, today())).toMatchObject({
      editable: true,
      archivable: true,
    });
    expect(join(id)).not.toBeNull();
    expect(library().runs.at(-1)?.pinnedVersionId).toBeNull();
    const versionId = edit(id, squats(30));
    expect(versionId).not.toBeNull();
    expect(challengePage(library(), id, today())?.challenge).toMatchObject({
      id: versionId,
      days: 30,
    });
    expect(archive(id)).toBe(id);
    expect(challengePage(library(), id, today())?.archived).toBe(true);
  });

  it('lets you edit only a challenge you made', () => {
    const id = create(squats(21)) ?? '';
    expect(challengePage(library(), id, today())?.editable).toBe(true);
    theirs('theirs', squats(21).parts);
    expect(challengePage(library(), 'theirs', today())?.editable).toBe(false);
    expect(challengePage(library(), floor.id, today())?.editable).toBe(false);
  });

  it('queues each write for the server once, in a versioned envelope', () => {
    const id = create(squats(21)) ?? '';
    const [{ runId: own }] = yourRuns(library(), today());
    const joined = join(floor.id) ?? '';
    leave(joined, null);
    edit(id, squats(30));

    expect(outbox().map(({ entity, entityId, op }) => [entity, entityId, op])).toEqual([
      ['challenge', id, 'create'],
      ['run', own, 'join'],
      ['run', joined, 'join'],
      ['run', joined, 'leave'],
      ['challenge', id, 'edit'],
    ]);
  });

  it('keeps why you left on the run and sends it, or null when you gave no reason', () => {
    const tooHard = join(floor.id) ?? '';
    const noReason = join(floor.id) ?? '';
    leave(tooHard, 'too_hard');
    leave(noReason, null);

    expect(library().runs.map(({ id, leaveReason }) => [id, leaveReason])).toEqual([
      [tooHard, 'too_hard'],
      [noReason, null],
    ]);
    const left = { endedOn: today(), endReason: 'left' };
    expect(outbox().filter(({ op }) => op === 'leave')).toEqual([
      {
        entity: 'run',
        entityId: tooHard,
        op: 'leave',
        payload: { ...left, leaveReason: 'too_hard' },
      },
      { entity: 'run', entityId: noReason, op: 'leave', payload: { ...left, leaveReason: null } },
    ]);
  });

  it('writes neither the change nor its outbox row when the outbox write fails', () => {
    const id = create(squats(21)) ?? '';
    const before = library();
    const queued = outbox();
    db().run(
      sql`create trigger full before insert on outbox begin select raise(abort, 'disk full'); end`,
    );
    try {
      expect(join(floor.id)).toBeNull();
      expect(create(squats(21))).toBeNull();
      expect(archive(id)).toBeNull();
    } finally {
      db().run(sql`drop trigger full`);
    }
    expect(library()).toEqual(before);
    expect(outbox()).toEqual(queued);
  });

  it("won't edit or archive a challenge that isn't yours", () => {
    theirs('theirs', squats(21).parts);
    const before = library();
    expect(edit(floor.id, squats(30))).toBeNull();
    for (const id of [floor.id, 'theirs', 'missing']) expect(archive(id)).toBeNull();
    expect(library()).toEqual(before);
    expect(outbox()).toEqual([]);
  });
});

describe('a plan from a newer app', () => {
  it("can't be joined; nothing is written", () => {
    theirs('newer', NEWER);
    expect(join('newer')).toBeNull();
    expect(library().runs).toEqual([]);
    expect(outbox()).toEqual([]);
  });

  it('keeps a run on it as one to update the app for, never shown with another version', () => {
    theirs('newer', squats(21).parts);
    const runId = join('newer') ?? '';
    addVersion('newer', 'newer-2', NEWER);
    db().update(schema.runs).set({ pinnedVersionId: 'newer-2' }).run();

    expect(yourRuns(library(), today())).toEqual([
      { challengeId: 'newer', runId, arenaId: null, name: 'Their', challenge: null },
    ]);
    expect(challengePage(library(), 'newer', today(), runId)).toMatchObject({
      runId,
      challenge: null,
      joined: null,
    });
  });
});

describe('a daily total', () => {
  it("adds up the run's own done workouts that day, leaving out other runs and free logs", () => {
    const id =
      create({
        ...squats(30),
        dailyTotal: true,
        parts: [{ steps: [{ exercise: 'pushup', goal: reps(500) }], rounds: 1 }],
      }) ?? '';
    const [{ runId }] = yourRuns(library(), today());
    const other = join(id) ?? '';
    const versionId = library().challenges.find((c) => c.id === id)?.currentVersionId ?? '';
    pushups(runId, versionId, 250);
    pushups(runId, versionId, 250);
    pushups(other, versionId, 300);
    pushups(null, null, 400);

    const mine = challengePage(library(), id, today(), runId)?.joined;
    expect(mine?.challenge && mine.amounts.at(-1)?.done).toEqual([500]);
    expect(mine?.challenge && mine.run.progress.at(-1)).toBe(1);
  });

  it('shows a day done before an edit raised the target against the target it was done for', () => {
    const daily = (n: number): Challenge => ({
      ...squats(30),
      dailyTotal: true,
      parts: [{ steps: [{ exercise: 'pushup', goal: reps(n) }], rounds: 1 }],
    });
    const id = create(daily(500)) ?? '';
    const [{ runId }] = yourRuns(library(), today());
    pushups(runId, library().challenges.find((c) => c.id === id)?.currentVersionId ?? '', 500);

    edit(id, daily(1000));

    const mine = challengePage(library(), id, today(), runId)?.joined;
    expect(mine?.run.progress.at(-1)).toBe(1);
    expect(mine?.amounts.at(-1)).toMatchObject({
      version: { parts: daily(500).parts },
      done: [500],
    });
  });
});

describe('restart on miss', () => {
  it('shows the stretch from the day after the last miss', () => {
    const id =
      create({
        ...squats(5),
        restartOnMiss: true,
        parts: [{ steps: [{ exercise: 'pushup', goal: reps(20) }], rounds: 1 }],
      }) ?? '';
    const [{ runId }] = yourRuns(library(), today());
    db()
      .update(schema.runs)
      .set({ startedOn: addDays(today(), -2) })
      .run();
    const versionId = library().challenges.find((c) => c.id === id)?.currentVersionId ?? '';
    pushups(runId, versionId, 20, noonDaysAgo(1), reps(20));

    const restarted = { from: addDays(today(), -1), day: 2, days: 5, progress: [1, 0] };
    const [mine] = yourRuns(library(), today());
    expect(mine.challenge && mine.run).toMatchObject(restarted);
    expect(challengePage(library(), id, today())?.joined?.run).toMatchObject(restarted);
  });
});

const noonDaysAgo = (n: number) => {
  const at = new Date();
  at.setDate(at.getDate() - n);
  at.setHours(12, 0, 0, 0);
  return at;
};

function pushups(
  runId: string | null,
  versionId: string | null,
  n: number,
  at = new Date(),
  goal = reps(500),
) {
  const workoutId = crypto.randomUUID();
  logSet(workoutStart(workoutId, { runId, versionId }, at), {
    id: crypto.randomUUID(),
    workoutId,
    planStep: 0,
    counterVersion: '1.0.0',
    exercise: 'pushup',
    round: 1,
    startedAt: 0,
    endedAt: 1,
    goal,
    reps: n,
    noReps: 0,
    heldMs: 0,
    attempts: [],
    takes: [],
    stats: null,
  });
  saveWorkout(workoutId);
}

describe('arena runs', () => {
  const arenaRuns = () =>
    db()
      .select()
      .from(schema.runs)
      .all()
      .filter((run) => run.groupChallengeId !== null)
      .map(({ id, groupChallengeId, startedOn, endedOn }) => ({
        id,
        arena: groupChallengeId,
        startedOn,
        endedOn,
      }));
  const arena = (arenaId: string, startsOn = today()) => ({
    arenaId,
    startsOn,
    challenge: squats(14),
  });

  it('runs an arena from its start as a private copy that only the Arenas tab shows', () => {
    const start = addDays(today(), 2);
    keepArenaRuns([arena('arena', start)]);
    keepArenaRuns([arena('arena', start)]);
    const [run] = arenaRuns();
    expect(arenaRuns()).toMatchObject([{ arena: 'arena', startedOn: start, endedOn: null }]);
    expect(catalog(library(), []).some(({ name }) => name === 'Squats')).toBe(false);
    expect(yourRuns(library(), today()).find((entry) => entry.runId === run.id)).toMatchObject({
      run: { day: 0 },
    });

    const started = yourRuns(library(), start).find((entry) => entry.runId === run.id);
    expect(started).toMatchObject({ arenaId: 'arena', run: { day: 1, days: 14 } });
    expect(arenaRun(library(), 'arena', start)?.runId).toBe(run.id);
    expect(outbox().map(({ entity, op }) => `${entity} ${op}`)).toEqual([
      'challenge create',
      'run join',
    ]);
  });

  it('gives one membership the same run, challenge and version ids on every phone', () => {
    keepArenaRuns([arena('arena')]);
    const first = outbox().map(({ entityId }) => entityId);
    for (const table of [schema.runs, schema.challengeVersions, schema.challenges, schema.outbox])
      db().delete(table).run();
    keepArenaRuns([arena('arena')]);
    expect(outbox().map(({ entityId }) => entityId)).toEqual(first);
    expect(library().runs.find((run) => run.groupChallengeId === 'arena')?.pinnedVersionId).toBe(
      library().versions.find((version) => version.challengeId === first[0])?.id,
    );
  });

  it("gives a repeating arena's later cycle the same run id on a phone that missed the first", () => {
    const second = addDays(today(), 7);
    keepArenaRuns([arena('arena')]);
    keepArenaRuns([arena('arena', second)]);
    const both = arenaRuns().find(({ startedOn }) => startedOn === second)?.id;
    for (const table of [schema.runs, schema.challengeVersions, schema.challenges, schema.outbox])
      db().delete(table).run();
    keepArenaRuns([arena('arena', second)]);
    expect(arenaRuns()).toMatchObject([{ id: both, startedOn: second, endedOn: null }]);
  });

  it('closes every run, copies included, of an arena the overview no longer lists', () => {
    keepArenaRuns([arena('kept'), arena('gone'), arena('left')]);
    db()
      .insert(schema.runs)
      .values({
        id: 'pulled-copy',
        challengeId: floor.id,
        groupChallengeId: 'gone',
        startedOn: today(),
      })
      .run();

    keepArenaRuns([arena('kept')]);
    expect(arenaRuns().map(({ arena, endedOn }) => `${arena} ${endedOn ?? 'open'}`)).toEqual([
      'kept open',
      `gone ${today()}`,
      `left ${today()}`,
      `gone ${today()}`,
    ]);
  });

  it('changes only the arenas a read owns', () => {
    keepArenaRuns([arena('a'), arena('b')]);
    keepArenaRuns([arena('c')], (id) => id === 'b');
    expect(arenaRuns().map(({ arena, endedOn }) => `${arena} ${endedOn ?? 'open'}`)).toEqual([
      'a open',
      `b ${today()}`,
    ]);
  });

  it('ends the run on leaving, and joining again starts a new one', () => {
    keepArenaRuns([arena('arena')]);
    leaveArena('arena');
    leaveArena('arena');
    expect(arenaRuns()).toMatchObject([{ endedOn: today() }]);
    expect(outbox().filter(({ op }) => op === 'leave')).toHaveLength(1);
    keepArenaRuns([arena('arena', addDays(today(), 1))]);
    const [first, second] = arenaRuns();
    expect(second).toMatchObject({ endedOn: null, startedOn: addDays(today(), 1) });
    expect(second.id).not.toBe(first.id);
    expect(arenaRun(library(), 'arena', addDays(today(), 1))?.runId).toBe(second.id);
  });
});
