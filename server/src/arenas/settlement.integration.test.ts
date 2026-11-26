import { afterEach, describe, expect, it, vi } from 'vite-plus/test';

import { detail, overview } from '@/arenas/contract';
import { addDays } from '@/lib/day';
import { deleteAccount, purgeDeleted } from '../account/store';
import { open } from '../db/db';
import {
  arena as settings,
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
import { proofUntil } from '../sync/store';
import { call, cronAt, env, idOf, signIn } from '../__fixtures__/worker';
import { detail as detailOf, join, leave, publish as publishAs, settleArenas } from './store';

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
  return cronAt(iso)();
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
    const arena = await read(detail, publish(ann.cookie, { startsOn, endless: true, stake: 50 }));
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
    expect(ended.people.map((p) => [p.alias ? null : p.name, p.outDay])).toEqual([
      [null, null],
      [bob.nickname, 2],
    ]);
    expect(ended.result).toMatchObject({ cancelled: null, winners: 1, payout: 0, pot: 100 });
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
        "insert into arena_people (arena_id, user_id, joined_at, joined_on, alias, stake) values (?, ?, 1, '2026-11-01', 0, 0)",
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
            "insert into workouts (user_id, id, run_id, day, started_at, ended_at, tz_offset_min, tz, proof_until, app_version, received_at) values (?, ?, 'run', ?, ?, ?, 0, 'UTC', ?, '1.0.0', ?)",
          ).bind(id, day, day, started, started + 120_000, proofUntil(day, 'UTC', 0), received),
          env.DB.prepare(
            `insert into sets (user_id, id, workout_id, plan_step, exercise, goal, reps, no_reps, held_ms, started_at, ended_at, counter_version, attempts, received_at) values (?, ?, ?, 0, 'squat', '{"type":"reps","n":10}', 10, 0, 0, ?, ?, '1.1.0', '[]', ?)`,
          ).bind(id, `${day}-set`, day, started, started + 60_000, received),
        ];
      }).flat(),
    ]);
    await env.DB.batch(statements);

    const reader = { userId: await idOf(org.cookie), anonymous: false };
    const seen = async (today: string) => {
      at(`${today}T01:00:00Z`);
      const found = await detailOf(open(env), reader, arena.id, today, Date.now());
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
    expect(ended.result).toMatchObject({ cancelled: null, size: 15, winners: lasted });
  });

  it('judges at most 30 arena-days a Cron run, leaving the rest to the next runs', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    at('2026-12-01T12:00:00Z');
    const backlog = ['backlog-a', 'backlog-b'];
    const startsOn = '2026-12-01';
    await env.DB.batch(
      backlog.flatMap((id) => [
        env.DB.prepare(
          "insert into arenas (id, owner_id, code, name, plan, days, daily_total, endless, starts_on, stake, size) values (?1, 'owner', ?1, 'Backlog', ?2, 30, 0, 0, ?3, 0, 10)",
        ).bind(id, JSON.stringify(PLAN), startsOn),
        ...['ann', 'bob'].map((who) =>
          env.DB.prepare(
            "insert into arena_people (arena_id, user_id, joined_at, joined_on, alias, stake) values (?, ?, 1, '2026-11-01', 0, 0)",
          ).bind(id, `${who}-${id}`),
        ),
        env.DB.prepare(
          "insert into runs (user_id, id, challenge_id, group_challenge_id, started_on, received_at) values (?, 'run', 'challenge', ?, ?, 1)",
        ).bind(`ann-${id}`, id, startsOn),
        ...Array.from({ length: 30 }, (_, d) => {
          const day = addDays(startsOn, d);
          const started = Date.parse(`${day}T08:00:00Z`);
          return [
            env.DB.prepare(
              "insert into workouts (user_id, id, run_id, day, started_at, ended_at, tz_offset_min, tz, proof_until, app_version, received_at) values (?, ?, 'run', ?, ?, ?, 0, 'UTC', ?, '1.0.0', ?)",
            ).bind(`ann-${id}`, day, day, started, started, proofUntil(day, 'UTC', 0), started),
            env.DB.prepare(
              `insert into sets (user_id, id, workout_id, plan_step, exercise, goal, reps, no_reps, held_ms, started_at, ended_at, counter_version, attempts, received_at) values (?, ?, ?, 0, 'squat', '{"type":"reps","n":10}', 10, 0, 0, ?, ?, '1.1.0', '[]', ?)`,
            ).bind(`ann-${id}`, `${day}-set`, day, started, started, started),
          ];
        }).flat(),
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
      'update arena_people set out_day = 3 where arena_id = ? and user_id = ?',
    ).bind(arena.id, bobId);
    const raced = racing(
      (sql) => sql.startsWith('update "arena_people"'),
      () => leaving.run(),
    );
    at('2026-12-05T01:00:00Z');
    const reader = { userId: await idOf(org.cookie), anonymous: false };
    const seen = await detailOf(open(raced), reader, arena.id, '2026-12-05', Date.now());
    expect(raced.raced()).toBe(true);
    expect(seen?.people.map((p) => p.outDay)).toEqual([null, 3]);
    expect(await row('select judged_through from arenas where id = ?', arena.id)).toEqual({
      judged_through: 0,
    });
  });

  it('retries a join or publish once when the caller left another arena under it, then answers busy, or the arena a twin made meanwhile', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    at('2026-12-01T12:00:00Z');
    const [org, joiner, ...others] = await Promise.all(
      ['bza', 'bzb', 'bzc', 'bzd', 'bze', 'bzf', 'bzg', 'bzh'].map((x) => trainer(x)),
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
    const joinerId = await idOf(joiner.cookie);
    const ends = theirs.map(
      ({ arena }) =>
        () =>
          leave(open(env), joinerId, arena.id, '2026-12-01', Date.now(), true),
    );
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

    const publishing = racing(inserting('arenas'), ...ends.slice(3, 5));
    expect(
      await publishAs(
        open(publishing),
        joinerId,
        settings({ startsOn, stake: 0 }),
        today,
        Date.now(),
        async () => false,
      ),
    ).toEqual({ problem: 'busy' });
    expect(publishing.raced()).toBe(true);

    const input = settings({ startsOn, stake: 0 });
    const publishingAs = (db: typeof env) =>
      publishAs(open(db), joinerId, input, today, Date.now(), async () => false);
    const twinned = racing(inserting('arenas'), ...ends.slice(5), () => publishingAs(env));
    expect(await publishingAs(twinned)).toEqual({ id: input.id });
    expect(twinned.raced()).toBe(true);
  });

  it('answers a publish whose twin with the same id landed mid-request with that arena, never the limit or karma the twin took', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    at('2026-12-01T12:00:00Z');
    const today = '2026-12-01';
    for (const [name, stake] of [
      ['twk', 100],
      ['twl', 5],
    ] as const) {
      const userId = await idOf((await trainer(name)).cookie);
      const input = settings({ startsOn: '2026-12-02', stake });
      const publishing = (db: typeof env) =>
        publishAs(open(db), userId, input, today, Date.now(), async () => false);
      const raced = racing(
        (sql) => sql.includes('from "nicknames"'),
        () => publishing(env),
      );
      expect(await publishing(raced), name).toEqual({ id: input.id });
      expect(raced.raced()).toBe(true);
    }
  });

  it('lands no join or publish for an account deleted while the request was in flight', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    at('2026-12-01T12:00:00Z');
    const [org, joiner, owner, late] = await Promise.all(
      ['dfa', 'dfb', 'dfc', 'dfd'].map((x) => trainer(x)),
    );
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
    await publishAs(
      open(publishing),
      ownerId,
      settings({ startsOn: '2026-12-05', stake: 0 }),
      today,
      Date.now(),
      async () => false,
    );
    expect(publishing.raced()).toBe(true);
    expect(await row('select 1 from arenas where owner_id = ?', ownerId)).toBeNull();
    expect(await row('select 1 from arena_people where user_id = ?', ownerId)).toBeNull();
  });

  it('purges only the deletions it found, so one finishing during the purge still waits for its day', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    at('2026-12-01T12:00:00Z');
    const [ann, bob, cy] = await Promise.all(['rpa', 'rpb', 'rpc'].map((x) => trainer(x)));
    const startsOn = '2026-12-03';
    const arena = await read(detail, publish(ann.cookie, { startsOn, endless: true, stake: 50 }));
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
      cancelled: null,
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
    const deleting = (who: Trainer, phoneDate?: string, bindings = env) =>
      call('/account', { method: 'DELETE', headers: { cookie: who.cookie }, phoneDate }, bindings);

    at('2026-12-04T22:30:00Z');
    expect((await deleting(ann, '2026-12-05')).status).toBe(204);
    expect((await deleting(kim, '2026-12-05', failingAt('update "arena_people"'))).status).toBe(
      500,
    );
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
          "insert into arenas (id, owner_id, code, name, plan, days, daily_total, endless, starts_on, stake, size, judged_through) values (?1, 'owner', ?1, 'Idle', ?2, 30, 0, 0, '2026-11-20', 0, 10, ?3)",
        ).bind(id, JSON.stringify(PLAN), judged),
        ...Array.from({ length: people }, (_, p) =>
          env.DB.prepare(
            "insert into arena_people (arena_id, user_id, joined_at, joined_on, alias, stake) values (?, ?, 1, '2026-11-01', 0, 0)",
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
        "select (select judged_through from arenas where id = 'due-day') as judged, (select cancelled from arenas where id = 'due-cancel') as cancelled",
      ),
    ).toEqual({ judged: 10, cancelled: 'tooFew' });
  });

  it('marks out, never removes, a member of a started arena when a deletion asked before the start is retried', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    at('2026-12-01T12:00:00Z');
    const [org, kim] = await Promise.all(['rba', 'rbb'].map((x) => trainer(x)));
    const startsOn = '2026-12-03';
    const arena = await read(detail, publish(org.cookie, { startsOn, stake: 10 }));
    await read(detail, joinBy(kim, arena.code));
    const kimId = await idOf(kim.cookie);
    const deleting = (bindings = env) =>
      call('/account', { method: 'DELETE', headers: { cookie: kim.cookie } }, bindings);

    at('2026-12-02T08:00:00Z');
    expect((await deleting(failingAt('delete from "arena_people"'))).status).toBe(500);
    at('2026-12-03T11:59:00Z');
    expect((await deleting()).status).toBe(204);
    expect(
      await row(
        'select out_day from arena_people where arena_id = ? and user_id = ?',
        arena.id,
        kimId,
      ),
    ).toEqual({ out_day: 1 });
    expect(await get(detail, org, `/arenas/${arena.id}`)).toMatchObject({ joined: 2, pot: 20 });
  });

  it('shows its members a running arena whose plan it cannot run, without a today', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    at('2026-12-02T12:00:00Z');
    const ann = await trainer('bpo');
    await env.DB.batch([
      env.DB.prepare(
        "insert into arenas (id, owner_id, code, name, plan, days, daily_total, endless, starts_on, stake, size) values ('bad-run', 'owner', 'bad-run', 'Bad', '\"no plan\"', 7, 0, 0, '2026-12-01', 5, 10)",
      ),
      env.DB.prepare(
        "insert into arena_people (arena_id, user_id, joined_at, joined_on, alias, stake) values ('bad-run', ?, 1, '2026-11-01', 0, 5), ('bad-run', 'someone-else', 2, '2026-11-01', 0, 5)",
      ).bind(await idOf(ann.cookie)),
    ]);
    expect((await get(overview, ann, '/arenas')).mine).toMatchObject([
      { id: 'bad-run', state: 'running', you: { today: null } },
    ]);
    expect(await get(detail, ann, '/arenas/bad-run')).toMatchObject({ you: { today: null } });
  });

  it('judges other arenas and purges other accounts while one arena holds a plan it cannot run', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    at('2026-11-01T12:00:00Z');
    const arenas = [
      { id: 'broken-plan', plan: '"no plan"' },
      ...['fine-a', 'fine-b', 'fine-c'].map((id) => ({ id, plan: JSON.stringify(PLAN) })),
    ];
    await env.DB.batch(
      arenas.flatMap(({ id, plan }) => [
        env.DB.prepare(
          "insert into arenas (id, owner_id, code, name, plan, days, daily_total, endless, starts_on, stake, size) values (?1, 'owner', ?1, 'Due', ?2, 7, 0, 0, '2026-11-01', 0, 10)",
        ).bind(id, plan),
        ...['ann', 'bob'].map((who) =>
          env.DB.prepare(
            "insert into arena_people (arena_id, user_id, joined_at, joined_on, alias, stake) values (?, ?, 1, '2026-11-01', 0, 0)",
          ).bind(id, `${who}-${id}`),
        ),
      ]),
    );
    await env.DB.prepare('insert into deletions (user_id, requested_at) values (?, 1)')
      .bind('ann-broken-plan')
      .run();
    const gone = await trainer('bpg');
    const goneId = await idOf(gone.cookie);
    expect(
      (await call('/account', { method: 'DELETE', headers: { cookie: gone.cookie } })).status,
    ).toBe(204);

    await cron('2026-11-04T00:00:00Z');
    expect(
      await row(
        "select (select count(*) from arenas where id like 'fine-%' and ended_on is not null) as judged, (select judged_through from arenas where id = 'broken-plan') as broken",
      ),
    ).toEqual({ judged: 3, broken: 0 });
    expect(
      await row(
        'select (select purged_at is not null from deletions where user_id = ?) as gone, (select purged_at is not null from deletions where user_id = ?) as waiting',
        goneId,
        'ann-broken-plan',
      ),
    ).toEqual({ gone: 1, waiting: 0 });
  });
});
