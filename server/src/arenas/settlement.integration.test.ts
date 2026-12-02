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
  nickname,
  PLAN,
  publish,
  racing,
  read,
  squats,
  trainer,
  type Trainer,
} from '../__fixtures__/arenas';
import { push } from '../__fixtures__/outbox';
import { proofUntil } from '../sync/proof-until';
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

const BERLIN = { tz: 'Europe/Berlin', tzOffsetMin: 60 };
const TALLINN = { tz: 'Europe/Tallinn', tzOffsetMin: 120 };
const PUSHUPS = [
  { steps: [{ exercise: 'pushup', goal: { type: 'reps', n: 10, last: 40 } }], rounds: 1 },
];

async function pushupArena(org: Trainer, member: Trainer, more: object = {}) {
  at('2026-11-27T12:00:00Z');
  const arena = await read(
    detail,
    publish(org.cookie, { startsOn: '2026-11-29', days: 30, plan: PUSHUPS, ...more }),
  );
  await read(detail, joinBy(member, arena.code));
  return arena;
}

async function pushedUps(
  who: Trainer,
  arena: { id: string; startsOn: string },
  day: string,
  zone: typeof BERLIN,
  { sentAt = `${day}T20:00:00Z`, startedAt = `${day}T08:00:00Z` } = {},
) {
  at(sentAt);
  expect(
    await push(await signIn(who.who), [
      arenaRun(arena.id, arena.startsOn),
      squats(arena.id, day, { ...zone, exercise: 'pushup', reps: 40, at: Date.parse(startedAt) }),
    ]),
  ).toMatchObject({ results: [{ ok: true }, { ok: true }] });
}

const standing = async (who: Trainer, arenaId: string) =>
  (await get(detail, who, `/arenas/${arenaId}`)).people.map((p) => [p.name, p.status, p.outDay]);

const storedOutDays = async (arenaId: string, people: Trainer[]) =>
  Promise.all(
    people.map(async (who) =>
      row(
        'select out_day from arena_people where arena_id = ? and user_id = ?',
        arenaId,
        await idOf(who.cookie),
      ),
    ),
  );

describe('arena settlement', () => {
  afterEach(() => void vi.useRealTimers());

  it('drops a member who deletes their account from a running arena: the stake leaves the pot and the rest play on', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    at('2026-12-01T12:00:00Z');
    const [ann, bob, alice] = await Promise.all(['kda', 'kdb', 'kdc'].map((x) => trainer(x)));
    const startsOn = '2026-12-03';
    const arena = await read(detail, publish(ann.cookie, { startsOn, endless: true, stake: 50 }));
    at('2026-12-01T12:01:00Z');
    for (const who of [bob, alice]) await read(detail, joinBy(who, arena.code));
    for (const who of [ann, bob, alice]) await trained(who, arena.id, startsOn, '2026-12-03');
    await trained(bob, arena.id, startsOn, '2026-12-04');

    at('2026-12-04T21:00:00Z');
    expect(
      (await call('/account', { method: 'DELETE', headers: { cookie: ann.cookie } })).status,
    ).toBe(204);
    expect(await get(detail, bob, `/arenas/${arena.id}`)).toMatchObject({ joined: 2, pot: 100 });
    await cron('2026-12-06T01:00:00Z');
    const ended = await get(detail, bob, `/arenas/${arena.id}`);
    expect(ended.people.map((p) => [p.name, p.outDay])).toEqual([
      [bob.nickname, null],
      [alice.nickname, 2],
    ]);
    expect(ended.result).toMatchObject({ cancelled: null, winners: 1, payout: 100, pot: 100 });
  });

  it('cancels a running arena on the day the second-last member deletes, and gives the one left their stake back', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    at('2026-12-01T12:00:00Z');
    const [ann, bob] = await Promise.all(['ola', 'olb'].map((x) => trainer(x)));
    const startsOn = '2026-12-03';
    const arena = await read(detail, publish(ann.cookie, { startsOn, stake: 50 }));
    await read(detail, joinBy(bob, arena.code));
    await trained(ann, arena.id, startsOn, '2026-12-03');
    for (const day of ['2026-12-03', '2026-12-04']) await trained(bob, arena.id, startsOn, day);

    at('2026-12-04T21:00:00Z');
    expect(
      (await call('/account', { method: 'DELETE', headers: { cookie: ann.cookie } })).status,
    ).toBe(204);
    expect((await get(detail, bob, `/arenas/${arena.id}`)).result).toMatchObject({
      cancelled: 'tooFew',
      endedOn: '2026-12-04',
      payout: 50,
      pot: 50,
    });
  });

  it('keeps a member who already missed a day in the pot when they delete their account, judged or not yet', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    at('2026-12-01T12:00:00Z');
    const [ann, bob] = await Promise.all(['moa', 'mob'].map((x) => trainer(x)));
    const judged = await read(
      detail,
      publish(ann.cookie, { startsOn: '2026-12-02', days: 3, stake: 50 }),
    );
    const pending = await read(
      detail,
      publish(ann.cookie, { startsOn: '2026-12-03', days: 3, stake: 50 }),
    );
    for (const arena of [judged, pending]) await read(detail, joinBy(bob, arena.code));
    for (const day of ['2026-12-02', '2026-12-03', '2026-12-04'])
      await trained(bob, judged.id, '2026-12-02', day);
    for (const day of ['2026-12-03', '2026-12-04', '2026-12-05'])
      await trained(bob, pending.id, '2026-12-03', day);
    await cron('2026-12-04T02:00:00Z');

    at('2026-12-04T12:00:00Z');
    expect(
      (await call('/account', { method: 'DELETE', headers: { cookie: ann.cookie } })).status,
    ).toBe(204);
    for (const arena of [judged, pending]) {
      expect(await get(detail, bob, `/arenas/${arena.id}`)).toMatchObject({ joined: 2, pot: 100 });
    }
    await cron('2026-12-08T02:00:00Z');
    for (const arena of [judged, pending]) {
      const ended = await get(detail, bob, `/arenas/${arena.id}`);
      expect(ended.people.map((p) => [p.alias, p.outDay])).toEqual([
        [true, 1],
        [false, null],
      ]);
      expect(ended.result).toMatchObject({ cancelled: null, winners: 1, payout: 100, pot: 100 });
    }
  });

  it('keeps a deleted organizer in an ended arena under an alias, with the result as it was, and frees the nickname', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    at('2026-12-01T12:00:00Z');
    const [ann, bob, cy] = await Promise.all(['eda', 'edb', 'edc'].map((x) => trainer(x)));
    const startsOn = '2026-12-03';
    const arena = await read(detail, publish(ann.cookie, { startsOn, days: 1, stake: 5 }));
    for (const who of [bob, cy]) await read(detail, joinBy(who, arena.code));
    for (const who of [ann, bob]) await trained(who, arena.id, startsOn, startsOn);
    await cron('2026-12-05T02:00:00Z');
    const before = await get(detail, bob, `/arenas/${arena.id}`);
    expect(before.result).toMatchObject({ winners: 2, pot: 15 });

    expect(
      (await call('/account', { method: 'DELETE', headers: { cookie: ann.cookie } })).status,
    ).toBe(204);
    await cron('2026-12-06T00:00:00Z');
    const after = await get(detail, bob, `/arenas/${arena.id}`);
    expect(after.result).toEqual(before.result);
    expect(after.people.map((p) => [p.alias, p.organizer, p.outDay])).toEqual(
      before.people.map((p) => [p.name === ann.nickname, p.organizer, p.outDay]),
    );
    expect(JSON.stringify(after)).not.toContain(ann.nickname);
    const newcomer = await signIn({
      sub: 'google-eda-new',
      email: 'eda-new@example.com',
      name: 'New',
    });
    expect((await nickname(newcomer, ann.nickname)).status).toBe(204);
  });

  it('keeps an account whose deletion failed half-way, and purges it once a retry finishes the job', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    at('2026-12-01T12:00:00Z');
    const [org, kim, lee] = await Promise.all(['hfa', 'hfb', 'hfc'].map((x) => trainer(x)));
    const arena = await read(detail, publish(org.cookie, { startsOn: '2026-12-03' }));
    const failed = [
      { who: kim, step: 'delete from "arena_people"', arenas: 1 },
      { who: lee, step: 'delete from "user"', arenas: 0 },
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
    for (const [i, { who, arenas }] of failed.entries()) {
      expect(await idOf(who.cookie)).toBe(ids[i]);
      expect(await kept(ids[i])).toEqual({ workouts: 1, arenas });
      expect(
        (await call('/account', { method: 'DELETE', headers: { cookie: who.cookie } })).status,
      ).toBe(204);
    }
    expect(
      await Promise.all(
        ids.map((id) => row('select count(*) as n from arena_people where user_id = ?', id)),
      ),
    ).toEqual([{ n: 0 }, { n: 0 }]);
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
        ...['ann', 'bob'].map((who) =>
          env.DB.prepare(
            "insert into runs (user_id, id, challenge_id, group_challenge_id, started_on, received_at) values (?, 'run', 'challenge', ?, ?, 1)",
          ).bind(`${who}-${id}`, id, startsOn),
        ),
        ...['ann', 'bob']
          .flatMap((who) =>
            Array.from({ length: 30 }, (_, d) => {
              const day = addDays(startsOn, d);
              const started = Date.parse(`${day}T08:00:00Z`);
              return [
                env.DB.prepare(
                  "insert into workouts (user_id, id, run_id, day, started_at, ended_at, tz_offset_min, tz, proof_until, app_version, received_at) values (?, ?, 'run', ?, ?, ?, 0, 'UTC', ?, '1.0.0', ?)",
                ).bind(
                  `${who}-${id}`,
                  day,
                  day,
                  started,
                  started,
                  proofUntil(day, 'UTC', 0),
                  started,
                ),
                env.DB.prepare(
                  `insert into sets (user_id, id, workout_id, plan_step, exercise, goal, reps, no_reps, held_ms, started_at, ended_at, counter_version, attempts, received_at) values (?, ?, ?, 0, 'squat', '{"type":"reps","n":10}', 10, 0, 0, ?, ?, '1.1.0', '[]', ?)`,
                ).bind(`${who}-${id}`, `${day}-set`, day, started, started, started),
              ];
            }),
          )
          .flat(),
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

  it('purges only the deletions it found, so one finishing during the purge keeps its data until the next', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    at('2026-12-01T12:00:00Z');
    const [ann, bob, cy] = await Promise.all(['rpa', 'rpb', 'rpc'].map((x) => trainer(x)));
    const startsOn = '2026-12-03';
    const arena = await read(detail, publish(ann.cookie, { startsOn, stake: 50 }));
    await read(detail, joinBy(bob, arena.code));
    for (const day of ['2026-12-03', '2026-12-04']) await trained(ann, arena.id, startsOn, day);
    const annId = await idOf(ann.cookie);
    at('2026-12-05T08:00:00Z');
    expect(
      (await call('/account', { method: 'DELETE', headers: { cookie: cy.cookie } })).status,
    ).toBe(204);

    const raced = racing(
      (sql) => sql.startsWith('update "arena_people" set user_id'),
      () => deleteAccount(open(env), annId, utcToday()),
    );
    await purgeDeleted(open(raced));
    expect(raced.raced()).toBe(true);
    expect(await row('select count(*) as n from workouts where user_id = ?', annId)).toEqual({
      n: 2,
    });
    await purgeDeleted(open(env));
    expect(await row('select count(*) as n from workouts where user_id = ?', annId)).toEqual({
      n: 0,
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

  it('loads no arena in a Cron run that has no day, no own-deadline out and no cancel due', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    at('2026-12-01T13:00:00Z');
    const arenas = [
      ...Array.from({ length: 60 }, (_, i) => ({ id: `idle-${i}`, judged: 11, people: 2 })),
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

  it('frees the seat and the stake of a member whose deletion, asked before the start, finishes on day 1', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    at('2026-12-01T12:00:00Z');
    const [org, kim, lee] = await Promise.all(['rba', 'rbb', 'rbc'].map((x) => trainer(x)));
    const startsOn = '2026-12-03';
    const arena = await read(detail, publish(org.cookie, { startsOn, stake: 10, size: 2 }));
    await read(detail, joinBy(kim, arena.code));
    const deleting = (bindings = env) =>
      call('/account', { method: 'DELETE', headers: { cookie: kim.cookie } }, bindings);

    at('2026-12-02T08:00:00Z');
    expect((await deleting(failingAt('delete from "arena_people"'))).status).toBe(500);
    at('2026-12-03T11:59:00Z');
    expect((await deleting()).status).toBe(204);
    expect(await get(detail, org, `/arenas/${arena.id}`)).toMatchObject({ joined: 1, pot: 10 });
    expect((await joinBy(lee, arena.code)).status).toBe(200);
  });

  it('frees the seat of a member who deletes once the start date has begun somewhere on Earth, as a leave does', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    at('2026-12-01T12:00:00Z');
    const [org, kim, lee] = await Promise.all(['swa', 'swb', 'swc'].map((x) => trainer(x)));
    const arena = await read(
      detail,
      publish(org.cookie, { startsOn: '2026-12-03', stake: 5, size: 2 }),
    );
    await read(detail, joinBy(kim, arena.code));
    at('2026-12-02T11:00:00Z');
    expect(
      (
        await call('/account', {
          method: 'DELETE',
          headers: { cookie: kim.cookie },
          phoneDate: '2026-12-02',
        })
      ).status,
    ).toBe(204);
    expect(await get(detail, org, `/arenas/${arena.id}`)).toMatchObject({ joined: 1, pot: 5 });
    expect((await joinBy(lee, arena.code)).status).toBe(200);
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
        'select (select purged_at is not null from deletions where user_id = ?) as gone, (select purged_at is not null from deletions where user_id = ?) as inBrokenArena',
        goneId,
        'ann-broken-plan',
      ),
    ).toEqual({ gone: 1, inBrokenArena: 1 });
  });
  it('puts a member out as soon as their own proof deadline for a missed day passes, by Cron or by a read', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    at('2026-11-27T12:00:00Z');
    const [ann, sam] = await Promise.all(['ota', 'otb'].map((x) => trainer(x)));
    const byCron = await pushupArena(ann, sam);
    const byRead = await pushupArena(ann, sam);
    for (const arena of [byCron, byRead]) {
      await pushedUps(ann, arena, '2026-11-29', TALLINN);
      await pushedUps(sam, arena, '2026-11-29', BERLIN);
      await pushedUps(ann, arena, '2026-11-30', TALLINN);
    }

    await cron('2026-12-01T10:59:00Z');
    expect(await storedOutDays(byCron.id, [ann, sam])).toEqual([
      { out_day: null },
      { out_day: null },
    ]);
    expect(await standing(ann, byRead.id)).toEqual([
      [ann.nickname, 'in', null],
      [sam.nickname, 'in', null],
    ]);

    at('2026-12-01T11:05:00Z');
    expect(await standing(ann, byRead.id)).toEqual([
      [ann.nickname, 'in', null],
      [sam.nickname, 'out', 2],
    ]);
    await cron('2026-12-01T11:05:00Z');
    expect(await storedOutDays(byCron.id, [ann, sam])).toEqual([{ out_day: null }, { out_day: 2 }]);
  });

  it('keeps in a member whose workout for the day arrives late but before their own deadline', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    at('2026-11-27T12:00:00Z');
    const [ann, sam] = await Promise.all(['oua', 'oub'].map((x) => trainer(x)));
    const arena = await pushupArena(ann, sam);
    await pushedUps(ann, arena, '2026-11-29', TALLINN);
    await pushedUps(sam, arena, '2026-11-29', BERLIN);
    await pushedUps(ann, arena, '2026-11-30', TALLINN);
    await pushedUps(sam, arena, '2026-11-30', BERLIN, {
      startedAt: '2026-11-30T18:00:00Z',
      sentAt: '2026-12-01T10:50:00Z',
    });

    at('2026-12-01T11:05:00Z');
    expect(await standing(ann, arena.id)).toEqual([
      [ann.nickname, 'in', null],
      [sam.nickname, 'in', null],
    ]);
  });

  it('splits an endless pot between the last two once both missed the same day, each out at their own deadline', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    at('2026-11-27T12:00:00Z');
    const [ann, sam] = await Promise.all(['ova', 'ovb'].map((x) => trainer(x)));
    const arena = await pushupArena(ann, sam, { endless: true, stake: 5 });
    await pushedUps(ann, arena, '2026-11-29', TALLINN);
    await pushedUps(sam, arena, '2026-11-29', BERLIN);

    at('2026-12-01T10:05:00Z');
    expect(await standing(ann, arena.id)).toEqual([
      [ann.nickname, 'out', 2],
      [sam.nickname, 'in', null],
    ]);
    at('2026-12-01T11:05:00Z');
    const bothOut = await get(detail, ann, `/arenas/${arena.id}`);
    expect(bothOut.people.map((p) => p.outDay)).toEqual([2, 2]);
    expect(bothOut.result).toBeNull();

    await cron('2026-12-02T01:00:00Z');
    expect((await get(detail, sam, `/arenas/${arena.id}`)).result).toMatchObject({
      endedOn: '2026-11-30',
      winners: 2,
      payout: 5,
      pot: 10,
    });
  });

  it('judges a member the server knows no time zone for when the day settles everywhere', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    at('2026-11-27T12:00:00Z');
    const [ann, cy] = await Promise.all(['owa', 'owb'].map((x) => trainer(x)));
    const arena = await pushupArena(ann, cy, { startsOn: '2026-11-30' });
    await pushedUps(ann, arena, '2026-11-30', BERLIN);

    at('2026-12-02T00:59:00Z');
    expect(await standing(ann, arena.id)).toEqual([
      [ann.nickname, 'in', null],
      [cy.nickname, 'in', null],
    ]);
    at('2026-12-02T01:01:00Z');
    expect(await standing(ann, arena.id)).toEqual([
      [ann.nickname, 'in', null],
      [cy.nickname, 'out', 1],
    ]);
  });
});
