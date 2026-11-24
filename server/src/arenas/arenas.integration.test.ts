import { afterEach, describe, expect, it, vi } from 'vite-plus/test';

import { detail, history, invite, overview } from '@/arenas/contract';
import { addDays } from '@/lib/day';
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
  send,
  squats,
  trainer,
} from '../__fixtures__/arenas';
import { push } from '../__fixtures__/outbox';
import {
  call,
  env,
  idOf,
  midnightCron,
  passedBeforeLimit,
  revenuecat,
  signIn,
} from '../__fixtures__/worker';
import { detail as detailOf, settleArenas } from './store';

const outcomes = async (responses: (Response | Promise<Response>)[]) =>
  (
    await Promise.all(
      responses.map(async (r) => {
        const answered = await r;
        return answered.status === 200 ? 200 : [answered.status, await answered.json()];
      }),
    )
  ).sort((a, b) => Number(a !== 200) - Number(b !== 200));

describe('arenas', () => {
  afterEach(() => void vi.useRealTimers());

  it('publishes, takes joins by code, judges synced days and pays those still in', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    at('2026-12-01T12:00:00Z');
    const [ann, bob, cat, dee] = await Promise.all(
      ['ann', 'bob', 'cat', 'dee'].map((name) => trainer(name)),
    );
    const published = await read(
      detail,
      publish(ann.cookie, { startsOn: '2026-12-03', stake: 50, size: 3 }),
    );
    expect(published).toMatchObject({ state: 'waiting', joined: 1, pot: 50, day: null });

    const preview = await read(
      invite,
      call(`/arenas/invite/${published.code}`, { headers: { cookie: bob.cookie } }),
    );
    expect(preview).toMatchObject({
      organizer: ann.nickname,
      problem: null,
      member: false,
      free: 100,
    });
    for (const [minute, joiner] of [bob, cat].entries()) {
      at(`2026-12-01T12:0${minute + 1}:00Z`);
      await read(detail, send(joiner.cookie, 'POST', `/arenas/invite/${published.code}/join`));
    }
    const full = await send(dee.cookie, 'POST', `/arenas/invite/${published.code}/join`);
    expect(full.status).toBe(409);
    expect(await full.json()).toEqual({ problem: 'full' });

    const id = published.id;
    at('2026-12-03T20:00:00Z');
    const phones = new Map(
      await Promise.all([ann, bob, cat].map(async (who) => [who, await signIn(who.who)] as const)),
    );
    for (const day of Array.from({ length: 7 }, (_, i) => addDays('2026-12-03', i))) {
      at(`${day}T20:00:00Z`);
      for (const who of day === '2026-12-03' ? [ann, bob, cat] : [ann, bob]) {
        const cookie = phones.get(who) ?? '';
        expect(await push(cookie, [arenaRun(id, '2026-12-03'), squats(id, day)])).toMatchObject({
          results: [{ ok: true }, { ok: true }],
        });
      }
    }
    at('2026-12-06T01:00:00Z');
    await settleArenas(open(env), Date.now());
    const running = await read(
      detail,
      call(`/arenas/${id}`, { headers: { cookie: await signIn(ann.who) } }),
    );
    expect(running).toMatchObject({ state: 'running', day: 4, stillIn: 2, pot: 150 });
    expect(running.people.map((p) => [p.nickname, p.status, p.outDay])).toEqual([
      [ann.nickname, 'in', null],
      [bob.nickname, 'in', null],
      [cat.nickname, 'out', 2],
    ]);

    at('2026-12-11T01:00:00Z');
    const annNow = await signIn(ann.who);
    const ended = await read(detail, call(`/arenas/${id}`, { headers: { cookie: annNow } }));
    expect(ended.state).toBe('ended');
    expect(ended.result).toMatchObject({ payout: 75, pot: 150, lasted: 2, size: 3 });

    const yours = await read(overview, call('/arenas', { headers: { cookie: annNow } }));
    expect(yours).toMatchObject({
      karma: 100 + 7 * 10 + 25,
      locked: 0,
      tier: 'bronze',
      nickname: ann.nickname,
      season: { month: '2026-12', endsOn: '2026-12-31', droppedFrom: null },
      mine: [],
      finished: { count: 1, lasted: 1, karma: 25 },
      results: [{ id, payout: 75 }],
    });
    const catNow = await signIn(cat.who);
    expect((await read(overview, call('/arenas', { headers: { cookie: catNow } }))).karma).toBe(
      100 + 10 - 50,
    );
    expect((await send(annNow, 'POST', '/arenas/results/seen', { ids: [id] })).status).toBe(204);
    expect(
      (await read(overview, call('/arenas', { headers: { cookie: annNow } }))).results,
    ).toEqual([]);
    const past = await read(history, call('/arenas/history', { headers: { cookie: annNow } }));
    expect(past).toMatchObject({ totals: { count: 1, lasted: 1, karma: 25 }, rows: [{ id }] });

    const page = await call(`/a/${published.code}`);
    expect(page.status).toBe(200);
    expect(await page.text()).toContain(`reprepgo://arena/join/${published.code}`);
    expect((await call('/a/nope')).status).toBe(404);
  }, 20_000);

  it('limits a free account to one open arena of its own, and Pro to none', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    at('2026-12-01T12:00:00Z');
    const free = await trainer('fay');
    revenuecat.customers.set(await idOf(free.cookie), 'none');
    expect((await publish(free.cookie)).status).toBe(200);
    const second = await publish(free.cookie);
    expect(second.status).toBe(409);
    expect(await second.json()).toEqual({ problem: 'limit' });

    const pro = await trainer('pia');
    expect((await publish(pro.cookie)).status).toBe(200);
    expect((await publish(pro.cookie)).status).toBe(200);
  });

  it('refuses a publish without a nickname or outside the next 60 days', async () => {
    const pro = await trainer('ned');
    const today = new Date().toISOString().slice(0, 10);
    expect((await publish(pro.cookie, { startsOn: addDays(today, -1) })).status).toBe(400);
    expect((await publish(pro.cookie, { startsOn: addDays(today, 61) })).status).toBe(400);
    expect((await publish(pro.cookie, { days: 8 })).status).toBe(400);
    expect((await publish(pro.cookie, { stake: 101 })).status).toBe(400);
    expect((await publish(pro.cookie, { size: 16 })).status).toBe(400);
    expect((await publish(pro.cookie, { dailyTotal: true })).status).toBe(400);
    const week = ['training', 'rest', 'training', 'rest', 'training', 'rest', 'training'];
    const restDays = { type: 'scheduled', session: PLAN, schedule: week };
    expect((await publish(pro.cookie, { plan: restDays })).status).toBe(400);
    const nameless = await signIn({ sub: 'google-nameless', email: 'x@example.com', name: 'X' });
    const refused = await publish(nameless);
    expect(refused.status).toBe(409);
    expect(await refused.json()).toEqual({ problem: 'nickname' });
  });

  it('runs a one-day arena: those who trained that day split the pot', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    at('2026-12-01T12:00:00Z');
    const [ann, bob] = await Promise.all(['one', 'two'].map((name) => trainer(name)));
    const arena = await read(
      detail,
      publish(ann.cookie, { startsOn: '2026-12-03', days: 1, stake: 20 }),
    );
    await read(detail, joinBy(bob, arena.code));
    at('2026-12-03T20:00:00Z');
    expect(
      await push(await signIn(ann.who), [
        arenaRun(arena.id, '2026-12-03'),
        squats(arena.id, '2026-12-03'),
      ]),
    ).toMatchObject({ results: [{ ok: true }, { ok: true }] });
    at('2026-12-05T01:00:00Z');
    await settleArenas(open(env), Date.now());
    const ended = await get(detail, ann, `/arenas/${arena.id}`);
    expect(ended.result).toMatchObject({ state: 'ended', days: 1, lasted: 1, payout: 40, pot: 40 });
  });

  it('refuses a join whose stake is over your free karma', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    at('2026-12-01T12:00:00Z');
    const [org, other, joiner] = await Promise.all(['org', 'oth', 'joi'].map((x) => trainer(x)));
    const big = await read(detail, publish(org.cookie, { startsOn: '2026-12-05', stake: 100 }));
    const small = await read(detail, publish(other.cookie, { startsOn: '2026-12-05', stake: 50 }));
    await read(detail, send(joiner.cookie, 'POST', `/arenas/invite/${small.code}/join`));
    const preview = await read(
      invite,
      call(`/arenas/invite/${big.code}`, { headers: { cookie: joiner.cookie } }),
    );
    expect(preview).toMatchObject({ problem: 'karma', free: 50 });
    const refused = await send(joiner.cookie, 'POST', `/arenas/invite/${big.code}/join`);
    expect(refused.status).toBe(409);
    expect(await refused.json()).toEqual({ problem: 'karma' });
  });

  it('returns the stake to someone leaving before the start, and on the organizer cancelling', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    at('2026-12-01T12:00:00Z');
    const [org, bob] = await Promise.all(['lea', 'lev'].map((x) => trainer(x)));
    const arena = await read(detail, publish(org.cookie, { startsOn: '2026-12-05', stake: 50 }));
    await read(detail, send(bob.cookie, 'POST', `/arenas/invite/${arena.code}/join`));
    const before = await read(overview, call('/arenas', { headers: { cookie: bob.cookie } }));
    expect(before).toMatchObject({ karma: 100, locked: 50, mine: [{ id: arena.id }] });

    expect((await send(bob.cookie, 'POST', `/arenas/${arena.id}/leave`)).status).toBe(204);
    const after = await read(overview, call('/arenas', { headers: { cookie: bob.cookie } }));
    expect(after).toMatchObject({ karma: 100, locked: 0, mine: [], results: [] });
    expect(
      (await read(detail, call(`/arenas/${arena.id}`, { headers: { cookie: org.cookie } }))).pot,
    ).toBe(50);
    expect((await call(`/arenas/${arena.id}`, { headers: { cookie: bob.cookie } })).status).toBe(
      404,
    );

    expect((await send(bob.cookie, 'POST', `/arenas/${arena.id}/cancel`)).status).toBe(404);
    expect((await send(org.cookie, 'POST', `/arenas/${arena.id}/cancel`)).status).toBe(204);
    const cancelled = await read(overview, call('/arenas', { headers: { cookie: org.cookie } }));
    expect(cancelled).toMatchObject({
      karma: 100,
      locked: 0,
      results: [{ id: arena.id, payout: 50 }],
    });
  });

  it('lets an organizer who can no longer cancel leave like anyone, freeing their own slot', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    at('2026-12-01T12:00:00Z');
    const [org, bob] = await Promise.all(['cca', 'ccb'].map((x) => trainer(x)));
    revenuecat.customers.set(await idOf(org.cookie), 'none');
    const arena = await read(detail, publish(org.cookie, { startsOn: '2026-12-03', stake: 50 }));
    expect(arena.canCancel).toBe(true);
    at('2026-12-01T12:01:00Z');
    expect((await read(detail, joinBy(bob, arena.code))).canCancel).toBe(false);

    at('2026-12-02T15:00:00Z');
    expect(await get(detail, org, `/arenas/${arena.id}`)).toMatchObject({
      state: 'waiting',
      organizer: true,
      canCancel: false,
    });
    const orgNow = await signIn(org.who);
    expect((await send(orgNow, 'POST', `/arenas/${arena.id}/leave`)).status).toBe(204);
    expect(await get(overview, org, '/arenas')).toMatchObject({ karma: 100, locked: 0, mine: [] });
    expect(await get(detail, bob, `/arenas/${arena.id}`)).toMatchObject({
      state: 'waiting',
      joined: 1,
    });
    expect((await publish(orgNow, { startsOn: '2026-12-05' })).status).toBe(200);
  });

  it('quotes free karma on an invite after settling what the caller has due', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    at('2026-12-01T12:00:00Z');
    const [joiner, other] = await Promise.all(['iva', 'ivb'].map((x) => trainer(x)));
    await read(detail, publish(joiner.cookie, { startsOn: '2026-12-02', stake: 100 }));
    const next = await read(detail, publish(other.cookie, { startsOn: '2026-12-05', stake: 100 }));
    at('2026-12-03T12:00:00Z');
    expect(await get(invite, joiner, `/arenas/invite/${next.code}`)).toMatchObject({
      problem: null,
      free: 100,
    });
  });

  it('starts an arena today, takes joins all through day 1, and cancels one left alone when day 1 ends everywhere', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    at('2026-12-01T15:00:00Z');
    const [tom, una, ola] = await Promise.all(['tom', 'una', 'ola'].map((x) => trainer(x)));
    expect((await publish(tom.cookie, { startsOn: '2026-11-30' })).status).toBe(400);
    const today = await read(detail, publish(tom.cookie, { startsOn: '2026-12-01', stake: 10 }));
    expect(today).toMatchObject({ state: 'running', day: 1, result: null });
    const lonely = await read(detail, publish(ola.cookie, { startsOn: '2026-12-01', stake: 10 }));
    at('2026-12-01T23:00:00Z');
    expect(await read(detail, joinBy(una, today.code))).toMatchObject({ day: 1, joined: 2 });
    at('2026-12-02T10:00:00Z');
    const late = await joinBy(una, lonely.code);
    expect([late.status, await late.json()]).toEqual([409, { problem: 'started' }]);
    at('2026-12-02T11:59:59Z');
    expect(await get(detail, ola, `/arenas/${lonely.id}`)).toMatchObject({
      state: 'running',
      day: 2,
    });
    at('2026-12-02T12:00:00Z');
    expect(await get(detail, ola, `/arenas/${lonely.id}`)).toMatchObject({
      state: 'cancelled',
      result: { state: 'cancelled', payout: 10, winners: 0 },
    });
    expect(await get(detail, tom, `/arenas/${today.id}`)).toMatchObject({ state: 'running' });
  });

  it('lets people leave by their own phase: waiting gets the stake back, running is out today, after the last day is refused', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    at('2026-12-01T12:00:00Z');
    const [org, bob, cat] = await Promise.all(['lpo', 'lpb', 'lpc'].map((x) => trainer(x)));
    const arena = await read(detail, publish(org.cookie, { startsOn: '2026-12-03', stake: 10 }));
    for (const who of [bob, cat]) await read(detail, joinBy(who, arena.code));
    expect((await send(cat.cookie, 'POST', `/arenas/${arena.id}/leave`)).status).toBe(204);
    expect(await get(overview, cat, '/arenas')).toMatchObject({ karma: 100, locked: 0, mine: [] });
    expect((await get(detail, org, `/arenas/${arena.id}`)).pot).toBe(20);

    at('2026-12-02T10:00:00Z');
    const cancelling = await send(await signIn(org.who), 'POST', `/arenas/${arena.id}/cancel`);
    expect(cancelling.status).toBe(409);

    at('2026-12-04T08:00:00Z');
    const bobNow = await signIn(bob.who);
    expect((await send(bobNow, 'POST', `/arenas/${arena.id}/leave`)).status).toBe(204);
    expect((await get(detail, bob, `/arenas/${arena.id}`)).you).toEqual({
      status: 'out',
      today: null,
    });

    at('2026-12-10T08:00:00Z');
    const judging = await get(detail, org, `/arenas/${arena.id}`);
    expect(judging).toMatchObject({ state: 'judging', day: null, todayDate: null, result: null });
    const orgNow = await signIn(org.who);
    expect((await send(orgNow, 'POST', `/arenas/${arena.id}/leave`)).status).toBe(409);
    expect((await get(overview, org, '/arenas')).mine).toMatchObject([
      { id: arena.id, state: 'judging', day: null },
    ]);

    at('2026-12-11T01:00:00Z');
    const ended = await get(detail, org, `/arenas/${arena.id}`);
    expect(ended).toMatchObject({ state: 'ended', result: { lasted: 0, winners: 0, payout: 0 } });
    expect((await send(await signIn(org.who), 'POST', `/arenas/${arena.id}/leave`)).status).toBe(
      409,
    );
  });

  it('counts a day only on sets received from the start of that local day to noon of the next, after a start on that day, judging an hour after that noon', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    at('2026-12-01T12:00:00Z');
    const [ann, bob, cat, dee, eve, fay, gus, hal, ivy] = await Promise.all(
      ['noa', 'nob', 'noc', 'nod', 'noe', 'nof', 'nog', 'noh', 'noi'].map((x) => trainer(x)),
    );
    const arena = await read(detail, publish(ann.cookie, { startsOn: '2026-12-03' }));
    for (const who of [bob, cat, dee, eve, fay, gus, hal, ivy]) {
      await read(detail, joinBy(who, arena.code));
    }
    const day = '2026-12-03';
    const sync = async (who: typeof ann, iso: string, workout: object) => {
      at(iso);
      expect(await push(await signIn(who.who), [arenaRun(arena.id, day), workout])).toMatchObject({
        results: [{ ok: true }, { ok: true }],
      });
    };
    await sync(eve, '2026-12-02T23:59:59.999Z', squats(arena.id, day));
    await sync(dee, '2026-12-03T20:00:00Z', squats(arena.id, day, { logged: false }));
    await sync(ann, '2026-12-04T12:00:00.000Z', squats(arena.id, day));
    await sync(cat, '2026-12-04T10:00:00.000Z', squats(arena.id, day, { tzOffsetMin: 120 }));
    await sync(bob, '2026-12-04T12:00:00.001Z', squats(arena.id, day));
    await sync(dee, '2026-12-04T12:00:00.001Z', squats(arena.id, day));
    await sync(
      fay,
      '2026-12-03T08:00:00Z',
      squats(arena.id, day, { at: Date.parse(`${day}T20:00:00Z`) }),
    );
    await sync(
      gus,
      '2026-12-03T20:00:00Z',
      squats(arena.id, day, { at: Date.parse('2026-12-02T08:00:00Z') }),
    );
    await sync(
      hal,
      '2026-12-03T08:01:02Z',
      squats(arena.id, day, { at: Date.parse('2026-12-03T08:00:03Z') }),
    );

    at('2026-12-05T00:00:00Z');
    const early = await get(detail, ann, `/arenas/${arena.id}`);
    expect(early.people.filter((p) => p.outDay !== null)).toEqual([]);
    await sync(
      ivy,
      '2026-12-05T00:00:00Z',
      squats(arena.id, day, { tzOffsetMin: -720, at: Date.parse('2026-12-04T08:00:00Z') }),
    );
    at('2026-12-05T01:00:00Z');
    const judged = await get(detail, ann, `/arenas/${arena.id}`);
    expect(Object.fromEntries(judged.people.map((p) => [p.nickname, p.outDay]))).toEqual({
      [ann.nickname]: null,
      [bob.nickname]: 1,
      [cat.nickname]: null,
      [dee.nickname]: 1,
      [eve.nickname]: 1,
      [fay.nickname]: 1,
      [gus.nickname]: 1,
      [hal.nickname]: null,
      [ivy.nickname]: null,
    });
    for (const [who, karma] of [
      [ann, 110],
      [hal, 110],
      [ivy, 110],
      [bob, 100],
      [eve, 100],
      [fay, 100],
      [gus, 100],
    ] as const)
      expect((await get(overview, who, '/arenas')).karma).toBe(karma);
  });

  it('spends free karma, a free slot and a place once under concurrent requests', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    at('2026-12-01T12:00:00Z');
    const [one, two, three, joiner, fay, gil, hal] = await Promise.all(
      ['cka', 'ckb', 'ckc', 'ckj', 'ckf', 'ckg', 'ckh'].map((x) => trainer(x)),
    );
    const startsOn = '2026-12-05';
    const [a, b] = await Promise.all(
      [one, two].map((who) => read(detail, publish(who.cookie, { startsOn, stake: 100 }))),
    );
    expect(await outcomes([joinBy(joiner, a.code), joinBy(joiner, b.code)])).toEqual([
      200,
      [409, { problem: 'karma' }],
    ]);
    expect((await get(overview, joiner, '/arenas')).locked).toBe(100);

    revenuecat.customers.set(await idOf(fay.cookie), 'none');
    expect(
      await outcomes([publish(fay.cookie, { startsOn }), publish(fay.cookie, { startsOn })]),
    ).toEqual([200, [409, { problem: 'limit' }]]);

    const pair = await read(detail, publish(three.cookie, { startsOn, size: 2 }));
    expect(await outcomes([joinBy(gil, pair.code), joinBy(hal, pair.code)])).toEqual([
      200,
      [409, { problem: 'full' }],
    ]);
    const roomy = await read(detail, publish(hal.cookie, { startsOn }));
    expect(await outcomes([joinBy(gil, roomy.code), joinBy(gil, roomy.code)])).toEqual([200, 200]);
    expect((await get(detail, hal, `/arenas/${roomy.id}`)).joined).toBe(2);
  });

  it('joins, reads, settles and acknowledges a full arena of 15 people', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    at('2026-12-01T12:00:00Z');
    const [org, last] = await Promise.all(['crowd', 'crowl'].map((x) => trainer(x)));
    const arena = await read(detail, publish(org.cookie, { startsOn: '2026-12-03', size: 15 }));
    await env.DB.batch(
      Array.from({ length: 13 }, (_, i) =>
        env.DB.prepare(
          'insert into arena_people (arena_id, user_id, joined_at, stake) values (?, ?, ?, 0)',
        ).bind(arena.id, `crowd-${arena.id}-${i}`, i),
      ),
    );
    expect(await read(detail, joinBy(last, arena.code))).toMatchObject({ joined: 15 });
    at('2026-12-11T01:00:00Z');
    await settleArenas(open(env), Date.now());
    const ended = await get(detail, org, `/arenas/${arena.id}`);
    expect(ended.people).toHaveLength(15);
    expect(ended.people.filter((p) => p.outDay === 1)).toHaveLength(15);
    expect(ended.result).toMatchObject({ state: 'ended', size: 15, lasted: 0, winners: 0 });
    const ids = [arena.id, ...Array.from({ length: 99 }, (_, i) => `other-${i}`)];
    const cookie = await signIn(org.who);
    expect((await send(cookie, 'POST', '/arenas/results/seen', { ids })).status).toBe(204);
    expect((await get(overview, org, '/arenas')).results).toEqual([]);
  }, 20_000);

  it("shows a deleted account's nickname to nobody, before and after the purge", async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    at('2026-12-01T12:00:00Z');
    const [org, bob, cat] = await Promise.all(['dla', 'dlb', 'dlc'].map((x) => trainer(x)));
    const arena = await read(detail, publish(org.cookie, { startsOn: '2026-12-03' }));
    at('2026-12-01T12:01:00Z');
    await read(detail, joinBy(bob, arena.code));
    at('2026-12-03T08:00:00Z');
    const orgNow = await signIn(org.who);
    expect((await call('/account', { method: 'DELETE', headers: { cookie: orgNow } })).status).toBe(
      204,
    );
    for (const purged of [false, true]) {
      if (purged) await midnightCron();
      const seen = await get(detail, bob, `/arenas/${arena.id}`);
      expect(seen.people.map((p) => [p.nickname, p.organizer, p.status])).toEqual([
        [null, true, 'out'],
        [bob.nickname, false, 'in'],
      ]);
      expect(
        (await get(invite, cat, `/arenas/invite/${arena.code}`)).organizer,
        `purged: ${purged}`,
      ).toBeNull();
    }
  });

  it('commits no verdict when the roster changed after it was judged, and answers with what is stored', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    at('2026-12-01T12:00:00Z');
    const org = await trainer('rsa');
    const arena = await read(detail, publish(org.cookie, { startsOn: '2026-12-02', stake: 10 }));
    const late = env.DB.prepare(
      'insert into arena_people (arena_id, user_id, joined_at, stake) values (?, ?, 1, 10)',
    ).bind(arena.id, `late-${arena.id}`);
    const raced = racing(
      (sql) => sql.startsWith('update "arenas"'),
      () => late.run(),
    );
    at('2026-12-03T12:00:00Z');
    const seen = await detailOf(
      open(raced),
      await idOf(org.cookie),
      arena.id,
      '2026-12-03',
      Date.now(),
    );
    expect(raced.raced()).toBe(true);
    expect(seen).toMatchObject({ state: 'running', joined: 2, result: null });
    const row = await env.DB.prepare(
      'select ended_on, (select count(*) from arena_people where arena_id = arenas.id and payout is not null) as paid from arenas where id = ?',
    )
      .bind(arena.id)
      .first();
    expect(row).toEqual({ ended_on: null, paid: 0 });
  });

  it('judges nothing for someone outside the arena, and limits the public invite page per caller', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    at('2026-12-01T12:00:00Z');
    const [org, stranger] = await Promise.all(['nma', 'nmb'].map((x) => trainer(x)));
    const arena = await read(detail, publish(org.cookie, { startsOn: '2026-12-02' }));
    at('2026-12-02T12:00:00Z');
    const cookie = await signIn(stranger.who);
    for (const path of [`/arenas/${arena.id}`, `/arenas/${arena.id}/leave`]) {
      const answered = await call(path, {
        method: path.endsWith('leave') ? 'POST' : 'GET',
        headers: { cookie },
      });
      expect(answered.status).toBe(404);
    }
    const row = await env.DB.prepare('select ended_on from arenas where id = ?')
      .bind(arena.id)
      .first();
    expect(row).toEqual({ ended_on: null });

    const page = async () =>
      (await call(`/a/${arena.code}`, { headers: { 'cf-connecting-ip': '192.0.2.77' } })).status;
    const passed = await passedBeforeLimit(page, 30);
    expect(passed).toBeGreaterThanOrEqual(30);
    expect(passed).toBeLessThanOrEqual(60);
    const signingIn = await call('/api/auth/sign-in/social', {
      method: 'POST',
      headers: { 'cf-connecting-ip': '192.0.2.77' },
    });
    expect(signingIn.status).not.toBe(429);
  });
});
