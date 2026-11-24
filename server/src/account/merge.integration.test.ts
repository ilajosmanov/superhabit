import * as Sentry from '@sentry/cloudflare';
import { describe, expect, it, vi } from 'vite-plus/test';

import { open } from '../db/db';
import { arenaRun, nickname, publish, send, squats } from '../__fixtures__/arenas';
import { create, done, freeze, join, push } from '../__fixtures__/outbox';
import { trace } from '../__fixtures__/trace';
import {
  anonymously,
  call,
  consent,
  env,
  idOf,
  link,
  me,
  midnightCron,
  signIn,
} from '../__fixtures__/worker';
import { mergeAccount } from './store';

vi.mock('@sentry/cloudflare', async (original) => ({
  ...(await original<typeof Sentry>()),
  captureMessage: vi.fn(),
}));

type Page = { rows: { entity: string; row: Record<string, unknown> }[]; cursor: number };
async function pull(cookie: string, after = 0) {
  const response = await call(`/sync?after=${after}`, { headers: { cookie } });
  if (!response.ok) throw new Error(`pull answered ${response.status}`);
  return response.json<Page>();
}
const count = async (table: string, userId: string) =>
  (
    await env.DB.prepare(`select count(*) as n from ${table} where user_id = ?`)
      .bind(userId)
      .first<{ n: number }>()
  )?.n;
const SYNCED = ['challenges', 'challenge_versions', 'runs', 'workouts', 'sets', 'streak_events'];
const counts = async (userId: string) =>
  Object.fromEntries(
    await Promise.all(SYNCED.map(async (t) => [t, await count(t, userId)] as const)),
  );
const grants = async (userId: string) =>
  (
    await env.DB.prepare(
      'select policy_version, withdrawn_at is not null as replaced from consents where user_id = ? order by policy_version, replaced',
    )
      .bind(userId)
      .all()
  ).results;
const share = (cookie: string, policyVersion = '2026-02-01') =>
  consent(cookie, { kind: 'traces', policyVersion, granted: true });
const upload = (cookie: string, setId: string) =>
  call(`/traces/${setId}`, { method: 'PUT', headers: { cookie }, body: trace(setId) });

let people = 0;
const person = () => {
  const n = ++people;
  return { sub: `google-merge-${n}`, email: `merge-${n}@example.com`, name: 'Mia Park' };
};

async function sharer(prefix: string) {
  const cookie = await anonymously();
  const id = await idOf(cookie);
  await share(cookie);
  await push(cookie, [
    create(`${prefix}-c`, `${prefix}-v`),
    join(`${prefix}-r`, `${prefix}-c`),
    done(`${prefix}-w`, `${prefix}-r`, [`${prefix}-s1`, `${prefix}-s2`]),
    freeze('2026-11-09'),
  ]);
  expect((await upload(cookie, `${prefix}-s1`)).status).toBe(204);
  return { cookie, id };
}

describe('signing in to Google after sharing anonymously', () => {
  it('moves everything into a new Google account and deletes the anonymous one', async () => {
    const anon = await sharer('empty');
    const who = person();
    const google = await link(who, anon.cookie);

    expect(await me(google)).toMatchObject({
      name: 'Mia Park',
      isAnonymous: false,
      consents: [{ kind: 'traces', policyVersion: '2026-02-01' }],
    });
    const googleId = await idOf(google);
    expect(await counts(googleId)).toEqual({
      challenges: 1,
      challenge_versions: 1,
      runs: 1,
      workouts: 1,
      sets: 2,
      streak_events: 1,
    });
    expect(await count('traces', googleId)).toBe(1);
    expect(await env.TRACES.head('traces/empty-s1.sht')).not.toBeNull();
    for (const table of [...SYNCED, 'traces', 'consents', 'changes']) {
      expect(await count(table, anon.id), table).toBe(0);
    }
    expect(await me(anon.cookie)).toBe(401);
    const deleted = await env.DB.prepare('select 1 from deletions where user_id = ?')
      .bind(anon.id)
      .first();
    expect(deleted).not.toBeNull();
    const rows = (await pull(google)).rows;
    expect(rows.map((r) => r.entity)).toEqual([
      'challenge_version',
      'challenge',
      'run',
      'workout',
      'streak_event',
    ]);
    expect(rows[1]?.row.owner).toBe(googleId);
    expect(Sentry.captureMessage).not.toHaveBeenCalled();
  });

  it("joins a Google account's data from another phone, which then pulls the moved rows", async () => {
    const who = person();
    const otherPhone = await signIn(who);
    const googleId = await idOf(otherPhone);
    await share(otherPhone, '2026-01-01');
    await push(otherPhone, [create('mine-c', 'mine-v'), done('mine-w', null, ['mine-s'])]);
    const before = await pull(otherPhone);

    const anon = await sharer('joined');
    const google = await link(who, anon.cookie);
    expect(await idOf(google)).toBe(googleId);
    expect(await me(google)).toMatchObject({
      consents: [{ kind: 'traces', policyVersion: '2026-02-01' }],
    });

    const after = await pull(otherPhone, before.cursor);
    expect(after.rows.map((r) => [r.entity, r.row.id])).toEqual([
      ['challenge_version', 'joined-v'],
      ['challenge', 'joined-c'],
      ['run', 'joined-r'],
      ['workout', 'joined-w'],
      ['streak_event', 'used:2026-11-09'],
    ]);
    expect(after.rows[3]?.row.sets).toHaveLength(2);
    expect(await count('workouts', googleId)).toBe(2);
    expect(await grants(googleId)).toEqual([
      { policy_version: '2026-01-01', replaced: 1 },
      { policy_version: '2026-02-01', replaced: 0 },
    ]);
    expect(await count('consents', anon.id)).toBe(0);
    expect(Sentry.captureMessage).not.toHaveBeenCalled();
  });

  it('changes nothing when run again', async () => {
    const anon = await sharer('twice');
    const google = await signIn(person());
    const googleId = await idOf(google);
    const db = open(env);
    await mergeAccount(db, anon.id, googleId);
    const first = await pull(google);
    const moved = await counts(googleId);

    await mergeAccount(db, anon.id, googleId);
    expect(await counts(googleId)).toEqual(moved);
    expect((await pull(google, first.cursor)).rows).toEqual([]);
    expect(Sentry.captureMessage).not.toHaveBeenCalled();
  });

  it('moves nothing when the anonymous account was deleted before the merge ran', async () => {
    const anon = await sharer('gone');
    const google = await signIn(person());
    await share(google, '2026-01-01');
    const googleId = await idOf(google);
    await call('/account', { method: 'DELETE', headers: { cookie: anon.cookie } });

    await mergeAccount(open(env), anon.id, googleId);
    expect(Object.values(await counts(googleId))).toEqual(SYNCED.map(() => 0));
    expect(await count('traces', googleId)).toBe(0);
    expect(await grants(googleId)).toEqual([{ policy_version: '2026-01-01', replaced: 0 }]);
    expect(await count('traces', anon.id)).toBe(1);
    expect((await pull(google)).rows).toEqual([]);
    vi.mocked(Sentry.captureMessage).mockClear();
  });

  it('keeps a row both accounts synced, reports it, and still signs in', async () => {
    const who = person();
    const otherPhone = await signIn(who);
    await share(otherPhone);
    await push(otherPhone, [done('clash-w', null, ['clash-s1', 'clash-s2'])]);
    expect((await upload(otherPhone, 'clash-s1')).status).toBe(204);
    const anon = await sharer('clash');

    const google = await link(who, anon.cookie);
    expect(await idOf(google)).toBe(await idOf(otherPhone));
    expect(await count('workouts', anon.id)).toBe(1);
    expect(await grants(await idOf(google))).toEqual([
      { policy_version: '2026-02-01', replaced: 0 },
      { policy_version: '2026-02-01', replaced: 1 },
    ]);
    expect(Sentry.captureMessage).toHaveBeenCalledWith(
      'merge left rows under the anonymous account',
      expect.objectContaining({
        extra: { challenges: 0, challenge_versions: 0, runs: 0, workouts: 1, sets: 2, videos: 0 },
      }),
    );
    vi.mocked(Sentry.captureMessage).mockClear();
    await midnightCron();
    expect(await count('traces', await idOf(google))).toBe(1);
    expect(await env.TRACES.head('traces/clash-s1.sht')).not.toBeNull();
  });

  it("keeps the Google account's freeze when both froze the same day", async () => {
    const who = person();
    const otherPhone = await signIn(who);
    const googleId = await idOf(otherPhone);
    const theirs = freeze('2026-11-09');
    await push(otherPhone, [
      {
        ...theirs,
        payload: { ...theirs.payload, event: { ...theirs.payload.event, createdAt: 1 } },
      },
    ]);
    const anon = await sharer('frozen');

    await link(who, anon.cookie);
    const events = await env.DB.prepare(
      'select user_id, created_at from streak_events where id = ? and user_id in (?, ?)',
    )
      .bind('used:2026-11-09', googleId, anon.id)
      .all();
    expect(events.results).toEqual([{ user_id: googleId, created_at: 1 }]);
    expect(Sentry.captureMessage).not.toHaveBeenCalled();
  });

  it.each([
    ['keeps the Google nickname', 'Mia.Google'],
    ['gives Google the anonymous nickname', null],
  ])('%s, moves the arenas and never frees the other name', async (_, googleName) => {
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      vi.setSystemTime(Date.parse('2026-12-01T12:00:00Z'));
      const anon = await anonymously();
      const tag = `${googleName ? 'k' : 't'}${people}`;
      expect((await nickname(anon, `Anon.${tag}`)).status).toBe(204);
      const arena = await publish(anon);
      expect(arena.status).toBe(200);
      const { id } = await arena.json<{ id: string }>();
      const who = person();
      if (googleName) {
        expect((await nickname(await signIn(who), `${googleName}.${tag}`)).status).toBe(204);
      }
      const google = await link(who, anon);
      const yours = await call('/arenas', { headers: { cookie: google } });
      expect(await yours.json()).toMatchObject({
        nickname: googleName ? `${googleName}.${tag}` : `Anon.${tag}`,
        mine: [{ id }],
      });
      const detail = await call(`/arenas/${id}`, { headers: { cookie: google } });
      expect(await detail.json()).toMatchObject({ organizer: true });
      const check = await call(`/nickname/check?name=anon.${tag}`, { headers: { cookie: google } });
      expect(await check.json()).toMatchObject({ free: false });
    } finally {
      vi.useRealTimers();
    }
  });

  it('folds the anonymous stake into the Google membership when both joined one arena', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      vi.setSystemTime(Date.parse('2026-12-01T12:00:00Z'));
      const tag = `both${people}`;
      const organizer = await signIn(person());
      expect((await nickname(organizer, `Org.${tag}`)).status).toBe(204);
      const published = await publish(organizer, { startsOn: '2026-12-03', stake: 10 });
      const { id, code } = await published.json<{ id: string; code: string }>();
      const anon = await anonymously();
      const who = person();
      const google = await signIn(who);
      for (const [cookie, name] of [
        [anon, `Anon.${tag}`],
        [google, `Mia.${tag}`],
      ]) {
        expect((await nickname(cookie, name)).status).toBe(204);
        expect((await send(cookie, 'POST', `/arenas/invite/${code}/join`)).status).toBe(200);
      }
      const merged = await link(who, anon);
      const yours = await call('/arenas', { headers: { cookie: merged } });
      expect(await yours.json()).toMatchObject({
        karma: 100,
        locked: 20,
        mine: [{ id, joined: 2, pot: 30 }],
      });
    } finally {
      vi.useRealTimers();
    }
  });

  it('keeps the better result when both accounts were in one arena, and drops the copies of its run', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      vi.setSystemTime(Date.parse('2026-12-01T12:00:00Z'));
      const tag = `best${people}`;
      const organizer = await signIn(person());
      expect((await nickname(organizer, `Org.${tag}`)).status).toBe(204);
      const startsOn = '2026-12-03';
      const opened = [];
      for (const days of [null, 7]) {
        const published = await publish(organizer, { startsOn, days, stake: 10 });
        opened.push(await published.json<{ id: string; code: string }>());
      }
      const [won, live] = opened.map((arena) => arena.id);
      vi.setSystemTime(Date.parse('2026-12-01T12:01:00Z'));
      const anon = await anonymously();
      const who = person();
      const google = await signIn(who);
      for (const [cookie, name] of [
        [anon, `Anon.${tag}`],
        [google, `Mia.${tag}`],
      ]) {
        expect((await nickname(cookie, name)).status).toBe(204);
        for (const { code } of opened) {
          expect((await send(cookie, 'POST', `/arenas/invite/${code}/join`)).status).toBe(200);
        }
      }
      vi.setSystemTime(Date.parse('2026-12-03T20:00:00Z'));
      for (const id of [won, live]) {
        await push(google, [arenaRun(id, startsOn)]);
        await push(anon, [arenaRun(id, startsOn), squats(id, startsOn)]);
      }
      vi.setSystemTime(Date.parse('2026-12-05T01:00:00Z'));
      for (const id of [won, live]) await call(`/arenas/${id}`, { headers: { cookie: organizer } });
      const anonId = await idOf(anon);

      const merged = await link(who, anon);
      const yours = await call('/arenas', { headers: { cookie: merged } });
      expect(await yours.json()).toMatchObject({
        mine: [{ id: live, joined: 2, pot: 30, you: { status: 'in' } }],
      });
      const past = await call('/arenas/history', { headers: { cookie: merged } });
      expect(await past.json()).toMatchObject({
        rows: [{ id: won, outDay: null, stake: 20, payout: 30, lasted: 1, winners: 1 }],
      });
      expect(await count('runs', anonId)).toBe(0);
      expect(Sentry.captureMessage).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it('keeps the winner count of a shared win after two of its winners merge', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      vi.setSystemTime(Date.parse('2026-12-01T12:00:00Z'));
      const tag = `split${people}`;
      const organizer = await signIn(person());
      expect((await nickname(organizer, `Org.${tag}`)).status).toBe(204);
      const startsOn = '2026-12-03';
      const published = await publish(organizer, { startsOn, days: null, stake: 10 });
      const { id, code } = await published.json<{ id: string; code: string }>();
      vi.setSystemTime(Date.parse('2026-12-01T12:01:00Z'));
      const anon = await anonymously();
      const who = person();
      const google = await signIn(who);
      for (const [cookie, name] of [
        [anon, `Anon.${tag}`],
        [google, `Mia.${tag}`],
      ]) {
        expect((await nickname(cookie, name)).status).toBe(204);
        expect((await send(cookie, 'POST', `/arenas/invite/${code}/join`)).status).toBe(200);
      }
      vi.setSystemTime(Date.parse('2026-12-03T20:00:00Z'));
      for (const [i, cookie] of [anon, google].entries()) {
        await push(cookie, [arenaRun(id, startsOn), squats(id, startsOn, { id: `w-${tag}-${i}` })]);
      }
      vi.setSystemTime(Date.parse('2026-12-06T01:00:00Z'));
      await call(`/arenas/${id}`, { headers: { cookie: organizer } });

      const merged = await link(who, anon);
      const past = await call('/arenas/history', { headers: { cookie: merged } });
      expect(await past.json()).toMatchObject({
        rows: [{ id, outDay: 2, stake: 20, payout: 30, winners: 2 }],
      });
    } finally {
      vi.useRealTimers();
    }
  });
});
