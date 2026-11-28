import { sql } from 'drizzle-orm';
import { beforeEach, describe, expect, it, vi } from 'vite-plus/test';

import { setSharing } from './consent';
import { SessionGone } from './server';
import {
  keepPro,
  keepSignIn,
  keepVideoBackup,
  markSignedOut,
  sessionNow,
  videoBackup,
  videoCacheStale,
} from './store';
import { restored, send, syncRound } from './sync';
import { db, migrateDatabase } from '@/storage/__fixtures__/database';
import { db as database } from '@/storage/database';
import { account, LOCAL, writeAccount } from '@/storage/account';
import { answerNow, POLICY_VERSION, writeSharing } from '@/storage/consent';
import { clearDatabase } from '@/storage/clear';
import { enqueue } from '@/storage/outbox';
import * as schema from '@/storage/schema';

type Init = {
  method?: string;
  body?: { changes?: { entityId: string }[]; granted?: boolean };
};
const fake = vi.hoisted(() => ({ fetch: vi.fn<(url: string, init?: Init) => Promise<unknown>>() }));
vi.mock('expo-constants', () => ({ default: {} }));
vi.mock('./auth-client', async () => ({
  authClient: { $fetch: fake.fetch },
  cookieTurn: (await import('@/lib/one-at-a-time')).oneAtATime(),
}));
vi.mock('expo-file-system', () => ({
  Paths: { document: 'documents' },
  Directory: class {
    exists = false;
  },
}));
vi.mock('expo-network', () => ({}));
vi.mock('@/storage/database', () => import('@/storage/__fixtures__/database'));

const sync = () => syncRound(true);
const offline = () => Promise.reject(new TypeError('Network request failed'));
const sent = () =>
  fake.fetch.mock.calls.flatMap(([, init]) =>
    init?.body?.changes ? [init.body.changes.map((c) => c.entityId)] : [],
  );
const queue = (entity: string, entityId: string) =>
  database().transaction((tx) =>
    enqueue(tx, { entity, entityId, op: 'add', data: { id: entityId } }),
  );
const outbox = () => db().select().from(schema.outbox).all();

const version = {
  id: 'v1',
  challengeId: 'c1',
  number: 1,
  name: 'Morning squats',
  days: 30,
  dailyTotal: false,
  restartOnMiss: true,
  plan: [{ steps: [{ exercise: 'squat', goal: { type: 'reps', n: 10 } }], rounds: 3 }],
  createdAt: 1,
};
const me = { id: 'me', name: 'Me', image: null };
const yearly = { plan: 'yearly' as const, trial: false, until: null, renews: true, manage: null };
const challenge = {
  id: 'c1',
  owner: 'me',
  visibility: 'private' as const,
  currentVersionId: 'v1',
};
const run = {
  id: 'r1',
  challengeId: 'c1',
  pinnedVersionId: null,
  groupChallengeId: null,
  startedOn: '2026-11-10',
  endedOn: null,
  endReason: null,
};
const workout = {
  id: 'w1',
  runId: 'r1',
  versionId: 'v1',
  day: '2026-11-11',
  status: 'done',
  startedAt: 1,
  endedAt: 2,
  tzOffsetMin: 120,
  tz: 'Europe/Tallinn',
  appVersion: '1.0.0',
  sets: [
    {
      id: 's1',
      workoutId: 'w1',
      planStep: 0,
      exercise: 'squat',
      goal: { type: 'reps', n: 10 },
      reps: 10,
      noReps: 0,
      heldMs: 0,
      startedAt: 1,
      endedAt: 2,
      counterVersion: '1.0.0',
      attempts: [],
      metrics: null,
    },
  ],
};

function server(pages: Record<string, object>) {
  fake.fetch.mockImplementation(async (url: string, init?: Init) => {
    if (init?.method === 'PUT') return { data: null, error: null };
    if (init?.body?.changes)
      return { data: { results: init.body.changes.map(() => ({ ok: true })) } };
    const after = new URL(url).searchParams.get('after') ?? '';
    const page = pages[after];
    return page ? { data: page } : offline();
  });
}

describe('sync: the outbox goes up, the account comes down', () => {
  beforeEach(async () => {
    await migrateDatabase();
    database().transaction((tx) => {
      clearDatabase(tx);
      writeAccount(tx, me);
    });
    keepPro(yearly);
    fake.fetch.mockReset();
  });

  it('free, sends for arenas and pulls nothing; on Pro the account comes back', async () => {
    keepPro(null);
    queue('streak_event', 'used:2026-11-09');
    server({ '0': { rows: [{ entity: 'challenge', row: challenge }], cursor: 1, more: false } });
    expect(await sync()).toEqual({ refusedIn: null, pulled: false });
    expect(sent()).toEqual([['used:2026-11-09']]);
    expect(fake.fetch.mock.calls.some(([url]) => url.includes('/sync?'))).toBe(false);
    expect(fake.fetch.mock.calls.some(([url]) => url.endsWith('/me'))).toBe(true);
    expect(db().select().from(schema.challenges).all()).toEqual([]);
    expect(restored()).toBe(false);

    keepPro(yearly);
    expect(await sync()).toEqual({ refusedIn: null, pulled: true });
    expect(db().select().from(schema.challenges).all()).toEqual([
      expect.objectContaining({ id: 'c1' }),
    ]);
    expect(restored()).toBe(true);
  });

  it('sends nothing for the placeholder: the outbox waits for Share or sign-in', async () => {
    database().transaction((tx) => writeAccount(tx, LOCAL));
    queue('streak_event', 'used:2026-11-09');
    await sync();
    expect(fake.fetch).not.toHaveBeenCalled();
    expect(outbox()).toHaveLength(1);
  });

  it('sends nothing for a Google account whose session ended, until it signs in again', async () => {
    database().transaction((tx) => writeAccount(tx, { ...me, signedOut: true }));
    queue('streak_event', 'used:2026-11-09');
    await sync();
    expect(fake.fetch).not.toHaveBeenCalled();
    expect(outbox()).toHaveLength(1);
  });

  it("keeps what it couldn't send while offline, and sends it once back online", async () => {
    queue('streak_event', 'used:2026-11-09');
    queue('streak_event', 'used:2026-11-10');
    fake.fetch.mockImplementation(offline);
    await expect(send()).rejects.toThrow('Network request failed');
    expect(outbox()).toHaveLength(2);

    fake.fetch.mockReset();
    server({});
    await send();
    expect(outbox()).toEqual([]);
    expect(sent()).toEqual([['used:2026-11-09', 'used:2026-11-10']]);
    await send();
    expect(sent()).toHaveLength(1);
  });

  it('parks a change the server refused with its reason, and the rest go on', async () => {
    queue('streak_event', 'a');
    queue('streak_event', 'b');
    queue('streak_event', 'c');
    fake.fetch.mockResolvedValue({
      data: { results: [{ ok: true }, { ok: false, reason: 'day: Invalid' }, { ok: true }] },
    });
    await send();
    expect(outbox()).toEqual([
      expect.objectContaining({ entityId: 'b', lastError: 'day: Invalid' }),
    ]);

    queue('streak_event', 'd');
    server({});
    await send();
    expect(sent().at(-1)).toEqual(['d']);
    expect(outbox().map((row) => row.entityId)).toEqual(['b']);

    queue('workout', 'long');
    queue('workout', 'huge');
    queue('workout', 'short');
    fake.fetch.mockImplementation(async (_url, init) => {
      const changes = init?.body?.changes ?? [];
      return changes.length > 1 || changes[0]?.entityId === 'huge'
        ? { data: null, error: { status: 413, message: 'Payload Too Large' } }
        : { data: { results: [{ ok: true }] } };
    });
    await send();
    expect(outbox().map((row) => [row.entityId, row.lastError])).toEqual([
      ['b', 'day: Invalid'],
      ['huge', 'over 1 MB'],
    ]);
  });

  it("on Pro the server doesn't see yet, the round sends and pulls nothing, without failing", async () => {
    queue('streak_event', 'used:2026-11-09');
    fake.fetch.mockImplementation(async (url: string, init?: Init) => {
      if (init?.body?.changes)
        return { data: { results: init.body.changes.map(() => ({ ok: true })) } };
      if (url.includes('/sync?'))
        return { data: null, error: { status: 402, message: 'pulling needs Pro' } };
      return { data: { consents: [] } };
    });
    expect(await sync()).toEqual({ refusedIn: sessionNow(), pulled: false });
    expect(sent()).toEqual([['used:2026-11-09']]);
    expect(restored()).toBe(false);
  });

  it('pulls the account back page by page, children before their parents; a cut-off pull resumes', async () => {
    const scheduled = {
      ...version,
      days: 3,
      plan: {
        type: 'scheduled',
        session: version.plan,
        schedule: ['training', 'rest', 'training'],
      },
    };
    const first = {
      rows: [
        { entity: 'challenge_version', row: scheduled },
        { entity: 'run', row: { ...run, pinnedVersionId: version.id } },
        { entity: 'workout', row: workout },
      ],
      cursor: 3,
      more: true,
    };
    const second = {
      rows: [{ entity: 'challenge', row: { ...challenge, origin: 'coach' } }],
      cursor: 4,
      more: false,
    };
    server({ '0': first });
    await expect(sync()).rejects.toThrow();
    expect(db().select().from(schema.sets).all()).toHaveLength(1);
    expect(restored()).toBe(false);

    server({ '3': second });
    expect(await sync()).toEqual({ refusedIn: null, pulled: true });
    expect(db().select().from(schema.challenges).all()).toEqual([
      expect.objectContaining({ id: 'c1', owner: 'me', currentVersionId: 'v1', origin: 'coach' }),
    ]);
    expect(db().select().from(schema.workouts).all()).toEqual([
      expect.objectContaining({ id: 'w1', status: 'done', runId: 'r1' }),
    ]);
    expect(restored()).toBe(true);
    expect(db().select().from(schema.challengeVersions).get()?.plan).toEqual(scheduled.plan);
    expect(db().select().from(schema.runs).get()?.pinnedVersionId).toBe(version.id);
    expect(db().all(sql`PRAGMA foreign_key_check`)).toEqual([]);
  });

  it('never lets a pulled row undo a change of this phone not sent yet', async () => {
    db().insert(schema.challenges).values(challenge).run();
    db().insert(schema.challengeVersions).values(version).run();
    db().insert(schema.runs).values(run).run();
    fake.fetch.mockImplementation(async () => {
      database().transaction((tx) => {
        tx.update(schema.runs).set({ endedOn: '2026-11-11', endReason: 'left' }).run();
        enqueue(tx, { entity: 'run', entityId: 'r1', op: 'leave', data: {} });
      });
      return { data: { rows: [{ entity: 'run', row: run }], cursor: 1, more: false } };
    });
    await sync();
    expect(db().select().from(schema.runs).all()).toEqual([
      expect.objectContaining({ endedOn: '2026-11-11' }),
    ]);
  });

  it('learns from another phone which videos are in the cloud, which are gone, and whether backup is on; a gone one empties the cache of streamed copies', async () => {
    const cloud = () =>
      db()
        .select()
        .from(schema.cloudVideos)
        .all()
        .map((row) => `${row.setId}:${row.take}.${row.type}`);
    server({
      '0': {
        rows: [
          { entity: 'video', row: { id: 's1:0', setId: 's1', take: 0, type: 'mp4' } },
          { entity: 'video', row: { id: 's1:1', setId: 's1', take: 1, type: 'mov' } },
          { entity: 'video_backup', row: { id: 'mine', on: true } },
        ],
        cursor: 3,
        more: false,
      },
    });
    keepVideoBackup({ on: false, mobileData: true });
    db().delete(schema.outbox).run();
    await sync();
    expect(cloud()).toEqual(['s1:0.mp4', 's1:1.mov']);
    expect(videoBackup()).toEqual({ on: true, mobileData: true });
    expect(videoCacheStale()).toBe(false);

    server({
      '3': {
        rows: [
          { entity: 'video', row: { id: 's1:0', gone: true } },
          { entity: 'video_backup', row: { id: 'mine', on: false } },
        ],
        cursor: 5,
        more: false,
      },
    });
    await sync();
    expect(cloud()).toEqual(['s1:1.mov']);
    expect(videoBackup()).toEqual({ on: false, mobileData: true });
    expect(videoCacheStale()).toBe(true);
  });

  it('sends the backup switch, and a pull never undoes a flip not sent yet', async () => {
    keepVideoBackup({ on: true, mobileData: false });
    expect(outbox()).toEqual([
      expect.objectContaining({ entity: 'video_backup', entityId: 'mine', payload: { on: true } }),
    ]);
    fake.fetch.mockImplementation(async (_url: string, init?: Init) => {
      if (init?.body?.changes)
        return { data: { results: init.body.changes.map(() => ({ ok: true })) } };
      keepVideoBackup({ on: false, mobileData: false });
      return {
        data: {
          rows: [{ entity: 'video_backup', row: { id: 'mine', on: true } }],
          cursor: 1,
          more: false,
        },
      };
    });
    await sync();
    expect(sent()).toEqual([['mine']]);
    expect(videoBackup().on).toBe(false);
  });

  it("takes the server's copy of a row whose change of this phone's was refused", async () => {
    db().insert(schema.challenges).values(challenge).run();
    db().insert(schema.challengeVersions).values(version).run();
    db().insert(schema.runs).values(run).run();
    queue('run', 'r1');
    fake.fetch.mockResolvedValueOnce({ data: { results: [{ ok: false, reason: 'op: Invalid' }] } });
    await send();
    expect(outbox()).toEqual([
      expect.objectContaining({ entityId: 'r1', lastError: 'op: Invalid' }),
    ]);
    const left = { ...run, endedOn: '2026-11-11', endReason: 'left', leaveReason: 'bored' };
    fake.fetch.mockResolvedValue({
      data: { rows: [{ entity: 'run', row: left }], cursor: 1, more: false },
    });
    await sync();
    expect(db().select().from(schema.runs).all()).toEqual([
      expect.objectContaining({ endedOn: '2026-11-11', leaveReason: 'bored' }),
    ]);
  });

  it("takes another phone's effort on a workout it has, but never undoes a pick of this phone's not sent yet", async () => {
    const effort = () =>
      db().select({ effort: schema.workouts.effort }).from(schema.workouts).get()?.effort;
    const pulled = (picked: string | null) => ({
      data: {
        rows: [{ entity: 'workout', row: { ...workout, effort: picked } }],
        cursor: 1,
        more: false,
      },
    });
    fake.fetch.mockResolvedValue(pulled(null));
    await sync();
    expect(effort()).toBeNull();
    fake.fetch.mockResolvedValue(pulled('hard'));
    await sync();
    expect(effort()).toBe('hard');
    fake.fetch.mockResolvedValue(pulled(null));
    await sync();
    expect(effort()).toBe('hard');

    fake.fetch.mockImplementation(async (url: string) => {
      if (!url.includes('/sync?')) return offline();
      database().transaction((tx) => {
        tx.update(schema.workouts).set({ effort: 'easy' }).run();
        enqueue(tx, { entity: 'workout', entityId: 'w1', op: 'effort', data: { effort: 'easy' } });
      });
      return pulled('okay');
    });
    await sync();
    expect(effort()).toBe('easy');
    expect(outbox()).toEqual([expect.objectContaining({ op: 'effort', lastError: null })]);
  });

  it('applies an archive from another phone and never clears it on a stale pull', async () => {
    db().insert(schema.challenges).values(challenge).run();
    db().insert(schema.challengeVersions).values(version).run();
    server({
      '0': {
        rows: [{ entity: 'challenge', row: { ...challenge, retiredAt: 1234 } }],
        cursor: 1,
        more: false,
      },
      '1': {
        rows: [{ entity: 'challenge', row: { ...challenge, retiredAt: null } }],
        cursor: 2,
        more: false,
      },
    });
    await sync();
    expect(db().select().from(schema.challenges).get()?.retiredAt).toBe(1234);
    await sync();
    expect(db().select().from(schema.challenges).get()?.retiredAt).toBe(1234);
  });

  it("sends a withdrawal of sharing made offline first, and fails the round while it can't", async () => {
    database().transaction((tx) =>
      writeSharing(tx, { traces: true, policyVersion: POLICY_VERSION }),
    );
    fake.fetch.mockImplementation(offline);
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    await setSharing(false);
    expect(outbox()).toMatchObject([{ entity: 'consent', op: 'withdraw' }]);

    fake.fetch.mockResolvedValue({ data: null, error: { status: 500, message: 'down' } });
    await expect(send()).rejects.toThrow('down');
    expect(outbox()).toHaveLength(1);

    fake.fetch.mockReset();
    server({});
    await send();
    expect(fake.fetch.mock.calls.at(-1)?.[1]).toMatchObject({
      method: 'PUT',
      body: { granted: false },
    });
    expect(outbox()).toEqual([]);
  });

  it('a pull answered after the phone was cleared keeps nothing, even for the same account signing in again', async () => {
    const page = { rows: [{ entity: 'run', row: run }], cursor: 9, more: false };
    for (const [next, cursor] of [
      [{ id: 'bob', name: 'Bob Day', image: null }, null],
      [me, '5'],
    ] as const) {
      database().transaction((tx) => {
        clearDatabase(tx);
        writeAccount(tx, me);
      });
      keepPro(yearly);
      if (cursor) db().insert(schema.syncCursors).values({ stream: 'changes', cursor }).run();
      let answer: (value: unknown) => void = () => {};
      fake.fetch.mockReturnValue(new Promise((resolve) => (answer = resolve)));
      const pulling = sync();
      await vi.waitFor(() => expect(fake.fetch).toHaveBeenCalled());
      database().transaction((tx) => {
        clearDatabase(tx);
        writeAccount(tx, next);
      });
      answer({ data: page });
      await pulling;
      expect(db().select().from(schema.runs).all()).toEqual([]);
      expect(db().select().from(schema.syncCursors).all()).toEqual([]);
      expect(restored()).toBe(false);
      fake.fetch.mockReset();
    }
  });

  it("signing in from an anonymous user that had pulled: nothing counts as restored until the account's own pull ends", async () => {
    database().transaction((tx) => writeAccount(tx, { ...me, id: 'anon', anonymous: true }));
    server({ '0': { rows: [], cursor: 3, more: false } });
    await sync();
    expect(restored()).toBe(true);

    await keepSignIn(me);
    expect(restored()).toBe(false);
    server({ '0': { rows: [], cursor: 9, more: false } });
    await sync();
    expect(restored()).toBe(true);
  });

  it('runs a send and a pull one at a time: a send waits for the round before it', async () => {
    queue('streak_event', 'a');
    const calls: string[] = [];
    let answerSend: () => void = () => {};
    fake.fetch.mockImplementation(async (url: string, init?: Init) => {
      calls.push(init?.method ?? 'GET');
      if (init?.body?.changes) {
        const results = init.body.changes.map(() => ({ ok: true }));
        await new Promise<void>((resolve) => (answerSend = resolve));
        return { data: { results } };
      }
      if (url.endsWith('/me'))
        return { data: { consents: [{ kind: 'traces', policyVersion: POLICY_VERSION }] } };
      return { data: { rows: [], cursor: 0, more: false } };
    });
    const round = sync();
    const another = send();
    await vi.waitFor(() => expect(calls).toEqual(['POST']));
    answerSend();
    await Promise.all([round, another]);
    expect(sent()).toEqual([['a']]);
    expect(answerNow()).toBe(true);
  });

  it('a session gone marks its account signed out, but never one that signed in meanwhile', async () => {
    queue('streak_event', 'a');
    let answer: (value: unknown) => void = () => {};
    fake.fetch.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    const sending = send();
    await vi.waitFor(() => expect(fake.fetch).toHaveBeenCalled());
    database().transaction((tx) => writeAccount(tx, { id: 'bob', name: 'Bob Day', image: null }));
    answer({ data: null, error: { status: 401, message: 'Unauthorized' } });
    await expect(sending).rejects.toBeInstanceOf(SessionGone);
    expect(account()).toMatchObject({ id: 'bob', signedOut: false });

    fake.fetch.mockResolvedValue({ data: null, error: { status: 401, message: 'Unauthorized' } });
    await expect(send()).rejects.toBeInstanceOf(SessionGone);
    expect(account()).toMatchObject({ id: 'bob', signedOut: true });
  });

  it('a session gone leaves alone the same account signed in again meanwhile', async () => {
    queue('streak_event', 'a');
    let answer: (value: unknown) => void = () => {};
    fake.fetch.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    const sending = send();
    await vi.waitFor(() => expect(fake.fetch).toHaveBeenCalled());
    const kept = account();
    if (!kept) throw new Error('no account');
    markSignedOut();
    await keepSignIn(kept);
    answer({ data: null, error: { status: 401, message: 'Unauthorized' } });
    await expect(sending).rejects.toBeInstanceOf(SessionGone);
    expect(account()).toMatchObject({ id: kept.id, signedOut: false });
  });
});
