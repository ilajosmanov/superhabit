import { afterEach, describe, expect, it, vi } from 'vite-plus/test';

import { detail } from '@/arenas/contract';
import { addDays } from '@/lib/day';
import { deleteAccount, purgeDeleted } from '../account/store';
import { open } from '../db/db';
import {
  arenaRun,
  at,
  get,
  joinBy,
  PLAN,
  publish,
  racing,
  read,
  squats,
  trainer,
  type Trainer,
} from '../__fixtures__/arenas';
import { push } from '../__fixtures__/outbox';
import { call, cronAt, env, idOf, signIn } from '../__fixtures__/worker';
import { cancel, detail as detailOf, join, publish as publishAs, settleArenas } from './store';

const row = (sql: string, ...values: unknown[]) =>
  env.DB.prepare(sql)
    .bind(...values)
    .first();

const failingAt = (step: string) => ({
  ...env,
  DB: new Proxy(env.DB, {
    get(db, key) {
      if (key === 'prepare') {
        return (query: string) => {
          if (query.startsWith(step)) throw new Error('D1_ERROR: lost');
          return db.prepare(query);
        };
      }
      const value: unknown = Reflect.get(db, key);
      return typeof value === 'function' ? value.bind(db) : value;
    },
  }),
});

const utcToday = () => new Date().toISOString().slice(0, 10);

const cron = (iso: string) => {
  at(iso);
  return cronAt(iso);
};

async function trained(who: Trainer, arenaId: string, startsOn: string, day: string) {
  at(`${day}T20:00:00Z`);
  expect(
    await push(await signIn(who.who), [arenaRun(arenaId, startsOn), squats(arenaId, day)]),
  ).toMatchObject({ results: [{ ok: true }, { ok: true }] });
}

describe('arena settlement', () => {
  afterEach(() => void vi.useRealTimers());

  it('purges a deleted account only once the day before its exit is judged, so its last trained day still wins', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    at('2026-12-01T12:00:00Z');
    const [ann, bob] = await Promise.all(['kda', 'kdb'].map((x) => trainer(x)));
    const startsOn = '2026-12-03';
    const arena = await read(detail, publish(ann.cookie, { startsOn, days: null, stake: 50 }));
    at('2026-12-01T12:01:00Z');
    await read(detail, joinBy(bob, arena.code));
    await trained(ann, arena.id, startsOn, '2026-12-03');
    await trained(bob, arena.id, startsOn, '2026-12-03');
    await trained(ann, arena.id, startsOn, '2026-12-04');

    at('2026-12-05T08:00:00Z');
    const annId = await idOf(ann.cookie);
    expect(
      (await call('/account', { method: 'DELETE', headers: { cookie: ann.cookie } })).status,
    ).toBe(204);
    await cron('2026-12-06T00:00:00Z');
    expect(await row('select count(*) as n from workouts where user_id = ?', annId)).toEqual({
      n: 2,
    });
    await cron('2026-12-06T01:00:00Z');
    const ended = await get(detail, bob, `/arenas/${arena.id}`);
    expect(ended.people.map((p) => [p.nickname, p.outDay])).toEqual([
      [null, null],
      [bob.nickname, 2],
    ]);
    expect(ended.result).toMatchObject({ state: 'ended', winners: 1, payout: 0, pot: 100 });
    await cron('2026-12-07T00:00:00Z');
    expect(await row('select count(*) as n from workouts where user_id = ?', annId)).toEqual({
      n: 0,
    });
  });

  it('keeps an account whose deletion failed half-way, and purges it once a retry finishes the job', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    at('2026-12-01T12:00:00Z');
    const [org, kim, lee] = await Promise.all(['hfa', 'hfb', 'hfc'].map((x) => trainer(x)));
    const arena = await read(detail, publish(org.cookie, { startsOn: '2026-12-03' }));
    const failed = [
      { who: kim, step: 'update "arena_people"', outDay: 1 },
      { who: lee, step: 'delete from "user"', outDay: 1 },
    ];
    for (const { who } of failed) await read(detail, joinBy(who, arena.code));
    for (const { who } of failed) await trained(who, arena.id, '2026-12-03', '2026-12-03');
    const ids = await Promise.all(failed.map(({ who }) => idOf(who.cookie)));
    for (const [i, { step }] of failed.entries()) {
      await expect(deleteAccount(open(failingAt(step)), ids[i] ?? '', utcToday())).rejects.toThrow(
        step,
      );
    }
    const kept = (userId: string | undefined) =>
      row(
        'select (select count(*) from workouts where user_id = ?1) as workouts, (select count(*) from arena_people where user_id = ?1) as arenas',
        userId,
      );

    await cron('2026-12-04T00:00:00Z');
    for (const [i, { who }] of failed.entries()) {
      expect(await idOf(who.cookie)).toBe(ids[i]);
      expect(await kept(ids[i])).toEqual({ workouts: 1, arenas: 1 });
      expect(
        (await call('/account', { method: 'DELETE', headers: { cookie: who.cookie } })).status,
      ).toBe(204);
    }
    expect(
      await Promise.all(
        ids.map((id) => row('select out_day from arena_people where user_id = ?', id)),
      ),
    ).toEqual(failed.map(({ outDay }) => ({ out_day: outDay })));
    await cron('2026-12-06T00:00:00Z');
    for (const id of ids) expect(await kept(id)).toEqual({ workouts: 0, arenas: 0 });
  });

  it('settles a full arena of real workouts day by day, and shows its today', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    at('2026-12-01T12:00:00Z');
    const org = await trainer('big');
    const startsOn = '2026-12-03';
    const arena = await read(detail, publish(org.cookie, { startsOn, size: 15 }));
    const people = Array.from({ length: 14 }, (_, i) => ({
      id: `big-${arena.id}-${i}`,
      days: i % 8,
    }));
    const statements = people.flatMap(({ id, days }) => [
      env.DB.prepare(
        'insert into arena_people (arena_id, user_id, joined_at, stake) values (?, ?, 1, 0)',
      ).bind(arena.id, id),
      env.DB.prepare(
        "insert into runs (user_id, id, challenge_id, group_challenge_id, started_on, received_at) values (?, 'run', 'challenge', ?, ?, 1)",
      ).bind(id, arena.id, startsOn),
      ...Array.from({ length: days }, (_, d) => {
        const day = addDays(startsOn, d);
        const started = Date.parse(`${day}T08:00:00Z`);
        const received = Date.parse(`${day}T20:00:00Z`);
        return [
          env.DB.prepare(
            "insert into workouts (user_id, id, run_id, day, started_at, ended_at, tz_offset_min, tz, app_version, received_at) values (?, ?, 'run', ?, ?, ?, 0, 'UTC', '1.0.0', ?)",
          ).bind(id, day, day, started, started + 120_000, received),
          env.DB.prepare(
            `insert into sets (user_id, id, workout_id, plan_step, exercise, goal, reps, no_reps, held_ms, started_at, ended_at, counter_version, attempts, received_at) values (?, ?, ?, 0, 'squat', '{"type":"reps","n":10}', 10, 0, 0, ?, ?, '1.1.0', '[]', ?)`,
          ).bind(id, `${day}-set`, day, started, started + 60_000, received),
        ];
      }).flat(),
    ]);
    await env.DB.batch(statements);

    const orgId = await idOf(org.cookie);
    const seen = async (today: string) => {
      at(`${today}T01:00:00Z`);
      const found = await detailOf(open(env), orgId, arena.id, today, Date.now());
      return found?.people ?? [];
    };
    const outOn = (days: number, through: number) => (days < through ? days + 1 : null);

    const second = await seen('2026-12-04');
    expect(second.filter((p) => p.today === 'done')).toHaveLength(
      people.filter(({ days }) => days >= 2).length,
    );

    const third = await seen('2026-12-07');
    expect(third.find((p) => p.you)?.outDay).toBe(1);
    const stillIn = people.filter(({ days }) => outOn(days, 3) === null).length;
    expect(third.filter((p) => p.outDay === null)).toHaveLength(stillIn);

    await seen('2026-12-11');
    const ended = await get(detail, org, `/arenas/${arena.id}`);
    expect(ended.people).toHaveLength(15);
    const byDay = (a: number | null, b: number | null) => (a ?? 8) - (b ?? 8);
    const expected = [1, ...people.map(({ days }) => outOn(days, 7))].sort(byDay);
    expect(ended.people.map((p) => p.outDay).sort(byDay)).toEqual(expected);
    const lasted = people.filter(({ days }) => days === 7).length;
    expect(ended.result).toMatchObject({ state: 'ended', size: 15, lasted, winners: lasted });
  });

  it('judges at most 30 arena-days a Cron run, leaving the rest to the next runs', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    at('2026-12-01T12:00:00Z');
    const backlog = ['backlog-a', 'backlog-b'];
    await env.DB.batch(
      backlog.flatMap((id) => [
        env.DB.prepare(
          "insert into arenas (id, owner_id, code, name, plan, daily_total, days, starts_on, stake, size, created_at) values (?1, 'owner', ?1, 'Backlog', ?2, 0, 30, '2026-12-03', 0, 10, 1)",
        ).bind(id, JSON.stringify(PLAN)),
        ...['ann', 'bob'].map((who) =>
          env.DB.prepare(
            'insert into arena_people (arena_id, user_id, joined_at, stake) values (?, ?, 1, 0)',
          ).bind(id, `${who}-${id}`),
        ),
      ]),
    );
    const judged = async () =>
      (await env.DB.prepare('select sum(judged_through) as days from arenas').first<number>(
        'days',
      )) ?? 0;
    const now = Date.parse('2027-01-10T01:00:00Z');
    for (const run of [1, 2]) {
      const before = await judged();
      await settleArenas(open(env), now);
      expect((await judged()) - before, `run ${run}`).toBe(30);
    }
  });

  it('commits no day when someone leaves between its read and its write, and answers with what is stored', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    at('2026-12-01T12:00:00Z');
    const [org, bob] = await Promise.all(['lga', 'lgb'].map((x) => trainer(x)));
    const arena = await read(detail, publish(org.cookie, { startsOn: '2026-12-03', stake: 10 }));
    at('2026-12-01T12:01:00Z');
    await read(detail, joinBy(bob, arena.code));
    const bobId = await idOf(bob.cookie);
    const leaving = env.DB.prepare(
      "update arena_people set out_day = 3, out_on = '2026-12-05' where arena_id = ? and user_id = ?",
    ).bind(arena.id, bobId);
    const raced = racing(
      (sql) => sql.startsWith('update "arena_people"'),
      () => leaving.run(),
    );
    at('2026-12-05T01:00:00Z');
    const orgId = await idOf(org.cookie);
    const seen = await detailOf(open(raced), orgId, arena.id, '2026-12-05', Date.now());
    expect(raced.raced()).toBe(true);
    expect(seen?.people.map((p) => p.outDay)).toEqual([null, 3]);
    expect(await row('select judged_through from arenas where id = ?', arena.id)).toEqual({
      judged_through: 0,
    });
  });

  it('refuses a join whose karma an arena settling between its read and its insert took', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    at('2026-12-01T12:00:00Z');
    const [org, joiner, other] = await Promise.all(['kra', 'krb', 'krc'].map((x) => trainer(x)));
    const lost = await read(
      detail,
      publish(org.cookie, { startsOn: '2026-12-03', days: null, stake: 100 }),
    );
    await read(detail, joinBy(joiner, lost.code));
    const next = await read(detail, publish(other.cookie, { startsOn: '2026-12-06', stake: 10 }));
    await trained(org, lost.id, '2026-12-03', '2026-12-03');

    const orgId = await idOf(org.cookie);
    const joinerId = await idOf(joiner.cookie);
    const raced = racing(
      (sql) => sql.startsWith('insert into "arena_people"'),
      () => detailOf(open(env), orgId, lost.id, '2026-12-05', Date.parse('2026-12-05T01:00:00Z')),
    );
    at('2026-12-04T23:59:00Z');
    const joined = await join(open(raced), joinerId, next.code, '2026-12-04', Date.now());
    expect(raced.raced()).toBe(true);
    expect(joined).toEqual({ problem: 'karma' });
    expect(
      await row('select 1 from arena_people where arena_id = ? and user_id = ?', next.id, joinerId),
    ).toBeNull();
  });

  it('retries a join or publish once when an unrelated arena ended under it, then answers busy', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    at('2026-12-01T12:00:00Z');
    const [org, joiner, ...others] = await Promise.all(
      ['bza', 'bzb', 'bzc', 'bzd', 'bze', 'bzf', 'bzg'].map((x) => trainer(x)),
    );
    const startsOn = '2026-12-05';
    const target = await read(detail, publish(org.cookie, { startsOn }));
    const theirs = await Promise.all(
      others.map(async (who) => ({
        id: await idOf(who.cookie),
        arena: await read(detail, publish(who.cookie, { startsOn })),
      })),
    );
    for (const { arena } of theirs) await read(detail, joinBy(joiner, arena.code));
    const ends = theirs.map(
      ({ id, arena }) =>
        () =>
          cancel(open(env), id, arena.id, '2026-12-01', Date.now()),
    );
    const joinerId = await idOf(joiner.cookie);
    const today = '2026-12-01';
    const inserting = (table: string) => (sql: string) => sql.startsWith(`insert into "${table}"`);

    const twice = racing(inserting('arena_people'), ...ends.slice(0, 2));
    expect(await join(open(twice), joinerId, target.code, today, Date.now())).toEqual({
      problem: 'busy',
    });
    expect(twice.raced()).toBe(true);
    const once = racing(inserting('arena_people'), ...ends.slice(2, 3));
    expect(await join(open(once), joinerId, target.code, today, Date.now())).toEqual({
      id: target.id,
    });
    expect(once.raced()).toBe(true);

    const publishing = racing(inserting('arenas'), ...ends.slice(3));
    const settings = {
      name: 'Squat week',
      plan: PLAN,
      dailyTotal: false,
      days: 7,
      startsOn,
      stake: 0,
      size: 10,
    };
    expect(
      await publishAs(open(publishing), joinerId, settings, today, Date.now(), async () => false),
    ).toEqual({ problem: 'busy' });
    expect(publishing.raced()).toBe(true);
  });

  it('lands no join or publish for an account deleted while the request was in flight', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    at('2026-12-01T12:00:00Z');
    const [org, joiner, owner] = await Promise.all(['dfa', 'dfb', 'dfc'].map((x) => trainer(x)));
    const arena = await read(detail, publish(org.cookie, { startsOn: '2026-12-05' }));
    const today = '2026-12-01';

    const joinerId = await idOf(joiner.cookie);
    const joining = racing(
      (sql) => sql.startsWith('insert into "arena_people"'),
      () => deleteAccount(open(env), joinerId, today),
    );
    await join(open(joining), joinerId, arena.code, today, Date.now());
    expect(joining.raced()).toBe(true);
    expect(await row('select 1 from arena_people where user_id = ?', joinerId)).toBeNull();

    const late = await trainer('dfd');
    const lateId = await idOf(late.cookie);
    const deleting = racing(
      (sql) => sql.startsWith('insert into "deletions"'),
      () => join(open(env), lateId, arena.code, today, Date.now()),
    );
    await deleteAccount(open(deleting), lateId, today);
    expect(deleting.raced()).toBe(true);
    expect(await row('select 1 from arena_people where user_id = ?', lateId)).toBeNull();

    const ownerId = await idOf(owner.cookie);
    const publishing = racing(
      (sql) => sql.startsWith('insert into "arenas"'),
      () => deleteAccount(open(env), ownerId, today),
    );
    const settings = {
      name: 'Squat week',
      plan: [{ steps: [{ exercise: 'squat', goal: { type: 'reps', n: 10 } }], rounds: 1 }],
      dailyTotal: false,
      days: 7,
      startsOn: '2026-12-05',
      stake: 0,
      size: 10,
    };
    await publishAs(open(publishing), ownerId, settings, today, Date.now(), async () => false);
    expect(publishing.raced()).toBe(true);
    expect(await row('select 1 from arenas where owner_id = ?', ownerId)).toBeNull();
    expect(await row('select 1 from arena_people where user_id = ?', ownerId)).toBeNull();
  });

  it('purges only the deletions it found, so one finishing during the purge still waits for its day', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    at('2026-12-01T12:00:00Z');
    const [ann, bob, cy] = await Promise.all(['rpa', 'rpb', 'rpc'].map((x) => trainer(x)));
    const startsOn = '2026-12-03';
    const arena = await read(detail, publish(ann.cookie, { startsOn, days: null, stake: 50 }));
    at('2026-12-01T12:01:00Z');
    await read(detail, joinBy(bob, arena.code));
    await trained(ann, arena.id, startsOn, '2026-12-03');
    await trained(bob, arena.id, startsOn, '2026-12-03');
    await trained(ann, arena.id, startsOn, '2026-12-04');
    const annId = await idOf(ann.cookie);
    at('2026-12-05T08:00:00Z');
    expect(
      (await call('/account', { method: 'DELETE', headers: { cookie: cy.cookie } })).status,
    ).toBe(204);

    at('2026-12-06T00:00:00Z');
    await settleArenas(open(env), Date.now());
    const raced = racing(
      (sql) => sql.startsWith('update "arena_people" set "user_id"'),
      () => deleteAccount(open(env), annId, utcToday()),
    );
    await purgeDeleted(open(raced));
    expect(raced.raced()).toBe(true);
    expect(await row('select count(*) as n from workouts where user_id = ?', annId)).toEqual({
      n: 2,
    });
    await cron('2026-12-06T01:00:00Z');
    expect((await get(detail, bob, `/arenas/${arena.id}`)).result).toMatchObject({
      state: 'ended',
      winners: 1,
      payout: 0,
      pot: 100,
    });
  });

  it('answers a join or publish from an account whose deletion is pending as signed out', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    at('2026-12-01T12:00:00Z');
    const [org, kim] = await Promise.all(['pda', 'pdb'].map((x) => trainer(x)));
    const arena = await read(detail, publish(org.cookie, { startsOn: '2026-12-05' }));
    await env.DB.prepare('insert into deletions (user_id, requested_at) values (?, ?)')
      .bind(await idOf(kim.cookie), Date.now())
      .run();
    expect((await joinBy(kim, arena.code)).status).toBe(401);
    expect((await publish(kim.cookie, { startsOn: '2026-12-05' })).status).toBe(401);
  });

  it('takes a deleted account out on the local day it asked, also when a retry finishes the deletion a day later', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    at('2026-12-01T12:00:00Z');
    const [org, ann, kim] = await Promise.all(['lda', 'ldb', 'ldc'].map((x) => trainer(x)));
    const startsOn = '2026-12-03';
    const arena = await read(detail, publish(org.cookie, { startsOn }));
    for (const who of [ann, kim]) await read(detail, joinBy(who, arena.code));
    for (const who of [ann, kim]) {
      for (const day of ['2026-12-03', '2026-12-04']) await trained(who, arena.id, startsOn, day);
    }
    const ids = await Promise.all([ann, kim].map((who) => idOf(who.cookie)));
    const deleting = (who: Trainer, timezone?: string, bindings = env) =>
      call('/account', { method: 'DELETE', headers: { cookie: who.cookie }, timezone }, bindings);

    at('2026-12-04T22:30:00Z');
    expect((await deleting(ann, 'Europe/Helsinki')).status).toBe(204);
    expect(
      (await deleting(kim, 'Europe/Helsinki', failingAt('update "arena_people"'))).status,
    ).toBe(500);
    at('2026-12-06T00:30:00Z');
    expect((await deleting(kim)).status).toBe(204);
    expect(
      await Promise.all(
        ids.map((id) => row('select out_day from arena_people where user_id = ?', id)),
      ),
    ).toEqual([{ out_day: 3 }, { out_day: 3 }]);
  });

  it('loads no arena in a Cron run that has no day and no cancel due', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    at('2026-12-01T13:00:00Z');
    const arenas = [
      ...Array.from({ length: 60 }, (_, i) => ({ id: `idle-${i}`, judged: 10, people: 2 })),
      { id: 'due-day', judged: 9, people: 2 },
      { id: 'due-cancel', judged: 10, people: 1 },
    ];
    await env.DB.batch(
      arenas.flatMap(({ id, judged, people }) => [
        env.DB.prepare(
          "insert into arenas (id, owner_id, code, name, plan, daily_total, days, starts_on, stake, size, created_at, judged_through) values (?1, 'owner', ?1, 'Idle', ?2, 0, 30, '2026-11-20', 0, 10, 1, ?3)",
        ).bind(id, JSON.stringify(PLAN), judged),
        ...Array.from({ length: people }, (_, p) =>
          env.DB.prepare(
            'insert into arena_people (arena_id, user_id, joined_at, stake) values (?, ?, 1, 0)',
          ).bind(id, `${id}-${p}`),
        ),
      ]),
    );
    const bound: unknown[] = [];
    const watched = new Proxy(env.DB, {
      get(db, key) {
        if (key === 'prepare') {
          return (query: string) =>
            new Proxy(db.prepare(query), {
              get(statement, name) {
                if (name === 'bind') {
                  return (...values: unknown[]) => {
                    bound.push(...values);
                    return statement.bind(...values);
                  };
                }
                const value: unknown = Reflect.get(statement, name);
                return typeof value === 'function' ? value.bind(statement) : value;
              },
            });
        }
        const value: unknown = Reflect.get(db, key);
        return typeof value === 'function' ? value.bind(db) : value;
      },
    });

    await settleArenas(open({ ...env, DB: watched }), Date.now());
    expect(bound.filter((v) => String(v).includes('idle-'))).toEqual([]);
    expect(
      await row(
        "select (select judged_through from arenas where id = 'due-day') as judged, (select cancelled_at is not null from arenas where id = 'due-cancel') as cancelled",
      ),
    ).toEqual({ judged: 10, cancelled: 1 });
  });
});
