import { afterEach, describe, expect, it, vi } from 'vite-plus/test';

import { detail, history, invite, overview, publicList } from '@/arenas/contract';
import { addDays } from '@/lib/day';
import { readChallengePlan } from '@/workout/plan/plan';
import { open } from '../db/db';
import {
  arenaRun,
  at,
  get,
  joinBy,
  leave,
  PLAN,
  publish,
  racing,
  read,
  send,
  squats,
  trainer,
  type Trainer,
} from '../__fixtures__/arenas';
import { push } from '../__fixtures__/outbox';
import { call, env, idOf, midnightCron, revenuecat, signIn } from '../__fixtures__/worker';
import { detail as detailOf, settleArenas } from './store';

vi.mock('@/workout/plan/plan', async (real) => {
  const plan = await real<typeof import('@/workout/plan/plan')>();
  return { ...plan, readChallengePlan: vi.fn(plan.readChallengePlan) };
});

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
      publish(ann.cookie, {
        startsOn: '2026-12-03',
        stake: 50,
        size: 3,
      }),
    );
    expect(published).toMatchObject({ state: 'waiting', joined: 1, pot: 50, day: null });

    const preview = await read(
      invite,
      call(`/arenas/invite/${published.code}`, { headers: { cookie: bob.cookie } }),
    );
    expect(preview).toMatchObject({ problem: null, member: false, free: 100 });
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
    expect(running.people.map((p) => [p.name, p.status, p.outDay])).toEqual([
      [ann.nickname, 'in', null],
      [bob.nickname, 'in', null],
      [cat.nickname, 'out', 2],
    ]);

    at('2026-12-11T01:00:00Z');
    const annNow = await signIn(ann.who);
    const ended = await read(detail, call(`/arenas/${id}`, { headers: { cookie: annNow } }));
    expect(ended.state).toBe('ended');
    expect(ended.result).toMatchObject({ cancelled: null, payout: 75, pot: 150, size: 3 });

    const yours = await read(overview, call('/arenas', { headers: { cookie: annNow } }));
    expect(yours).toMatchObject({
      free: 100 + 7 * 10 + 25,
      reserved: 0,
      tier: 'bronze',
      nickname: ann.nickname,
      season: { month: '2026-12', droppedFrom: null },
      mine: [],
      finished: { count: 1, lasted: 1, karma: 25 },
      results: [{ id, payout: 75 }],
    });
    const catNow = await signIn(cat.who);
    expect((await read(overview, call('/arenas', { headers: { cookie: catNow } }))).free).toBe(
      100 + 10 - 50,
    );
    expect((await send(annNow, 'POST', '/arenas/results/seen', { ids: [id] })).status).toBe(204);
    expect(
      (await read(overview, call('/arenas', { headers: { cookie: annNow } }))).results,
    ).toEqual([]);
    const past = await read(history, call('/arenas/history', { headers: { cookie: annNow } }));
    expect(past).toMatchObject({
      totals: { count: 1, lasted: 1, karma: 25 },
      rows: [{ id, startsOn: '2026-12-03' }],
    });

    const page = await call(`/a/${published.code}`);
    expect(page.status).toBe(200);
    const html = await page.text();
    expect(html).toContain(`reprepgo://arena/join/${published.code}`);
    expect(html).not.toContain('Squat week');
  });

  it('limits a free account to one open arena of its own, and Pro to none', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    at('2026-12-01T12:00:00Z');
    const free = await trainer('fay');
    revenuecat.customers.set(await idOf(free.cookie), 'none');
    const organizing = async () =>
      (await read(overview, call('/arenas', { headers: { cookie: free.cookie } }))).organizing;
    expect(await organizing()).toBe(false);
    expect((await publish(free.cookie)).status).toBe(200);
    expect(await organizing()).toBe(true);
    const second = await publish(free.cookie);
    expect(second.status).toBe(409);
    expect(await second.json()).toEqual({ problem: 'limit' });

    const pro = await trainer('pia');
    expect((await publish(pro.cookie)).status).toBe(200);
    expect((await publish(pro.cookie)).status).toBe(200);
  });

  it('starts an arena from today to 60 days ahead, takes any challenge with rest days, daily totals or ∞, and refuses a publish without a nickname', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    at('2026-12-20T12:00:00Z');
    const pro = await trainer('ned');
    const refusal = async (settings: object) => {
      const answered = await publish(pro.cookie, settings);
      return [answered.status, await answered.json()];
    };
    expect(await refusal({ startsOn: '2026-12-19' })).toEqual([409, { problem: 'start' }]);
    expect(await refusal({ startsOn: '2027-02-19' })).toEqual([409, { problem: 'start' }]);
    const week = ['training', 'rest', 'training', 'training', 'training', 'rest', 'training'];
    for (const settings of [
      { days: 0 },
      { days: 366 },
      { stake: 101 },
      { size: 16 },
      { public: undefined },
      { endless: undefined },
      { plan: { type: 'scheduled', session: PLAN, schedule: ['training', 'rest'] } },
      { dailyTotal: true, plan: [...PLAN, ...PLAN] },
    ]) {
      expect((await publish(pro.cookie, settings)).status, JSON.stringify(settings)).toBe(400);
    }
    const scheduled = { type: 'scheduled', session: PLAN, schedule: week };
    expect(
      await read(detail, publish(pro.cookie, { startsOn: '2027-02-18', plan: scheduled })),
    ).toMatchObject({ days: 7, startsOn: '2027-02-18', plan: scheduled, endless: false });
    expect(
      await read(
        detail,
        publish(pro.cookie, { startsOn: '2026-12-31', days: 30, endless: true, dailyTotal: true }),
      ),
    ).toMatchObject({ days: 30, endless: true, dailyTotal: true, public: true });
    const nameless = await signIn({ sub: 'google-nameless', email: 'x@example.com', name: 'X' });
    expect(await (await publish(nameless)).json()).toEqual({ problem: 'nickname' });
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
    expect(ended.result).toMatchObject({ cancelled: null, days: 1, payout: 40, pot: 40 });
  });

  it("runs a challenge's rest days as rest: today reads rest and nobody goes out on one", async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    at('2026-12-01T12:00:00Z');
    const [ann, bob] = await Promise.all(['rda', 'rdb'].map((name) => trainer(name)));
    const plan = { type: 'scheduled', session: PLAN, schedule: ['training', 'rest'] };
    const arena = await read(
      detail,
      publish(ann.cookie, { startsOn: '2026-12-03', days: 2, endless: true, plan }),
    );
    await read(detail, joinBy(bob, arena.code));
    for (const day of ['2026-12-03', '2026-12-05']) {
      at(`${day}T20:00:00Z`);
      for (const who of [ann, bob]) {
        expect(
          await push(await signIn(who.who), [
            arenaRun(arena.id, '2026-12-03'),
            squats(arena.id, day),
          ]),
        ).toMatchObject({ results: [{ ok: true }, { ok: true }] });
      }
      if (day === '2026-12-03') {
        at('2026-12-04T12:00:00Z');
        expect(await get(detail, ann, `/arenas/${arena.id}`)).toMatchObject({
          day: 2,
          you: { today: 'rest' },
          people: [{ today: 'rest' }, { today: 'rest' }],
        });
      }
    }
    at('2026-12-07T01:00:00Z');
    const judged = await get(detail, ann, `/arenas/${arena.id}`);
    expect(judged).toMatchObject({ state: 'running', day: 5, stillIn: 2, result: null });
    expect(judged.people.map((p) => p.outDay)).toEqual([null, null]);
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

  it('returns the stake to someone leaving before the start; only the organizer cancels, refunding everyone', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    at('2026-12-01T12:00:00Z');
    const [org, bob, cy] = await Promise.all(['lea', 'lev', 'lew'].map((x) => trainer(x)));
    const arena = await read(detail, publish(org.cookie, { startsOn: '2026-12-05', stake: 50 }));
    for (const who of [bob, cy]) await read(detail, joinBy(who, arena.code));
    const before = await read(overview, call('/arenas', { headers: { cookie: bob.cookie } }));
    expect(before).toMatchObject({ free: 50, reserved: 50, mine: [{ id: arena.id }] });

    const byMember = await send(bob.cookie, 'POST', `/arenas/${arena.id}/cancel`);
    expect([byMember.status, await byMember.json()]).toEqual([403, { problem: 'notOrganizer' }]);
    expect((await leave(bob, arena.id, true)).status).toBe(204);
    const after = await read(overview, call('/arenas', { headers: { cookie: bob.cookie } }));
    expect(after).toMatchObject({ free: 100, reserved: 0, mine: [], results: [] });
    expect(
      (await read(detail, call(`/arenas/${arena.id}`, { headers: { cookie: org.cookie } }))).pot,
    ).toBe(100);
    const gone = await call(`/arenas/${arena.id}`, { headers: { cookie: bob.cookie } });
    expect([gone.status, await gone.json()]).toEqual([404, { problem: 'gone' }]);
    const again = await leave(bob, arena.id, true);
    expect([again.status, await again.json()]).toEqual([404, { problem: 'gone' }]);

    for (const attempt of [1, 2]) {
      const cancelled = await send(org.cookie, 'POST', `/arenas/${arena.id}/cancel`);
      expect(cancelled.status, `attempt ${attempt}`).toBe(204);
    }
    expect(
      await read(overview, call('/arenas', { headers: { cookie: org.cookie } })),
    ).toMatchObject({
      free: 100,
      reserved: 0,
      results: [{ id: arena.id, payout: 50, cancelled: 'you' }],
    });
    expect(await read(overview, call('/arenas', { headers: { cookie: cy.cookie } }))).toMatchObject(
      {
        free: 100,
        reserved: 0,
        results: [{ id: arena.id, payout: 50, cancelled: 'organizer' }],
      },
    );
  });

  it('cancels for everyone, refunding them, when the organizer leaves before anyone started', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    at('2026-12-01T12:00:00Z');
    const [org, bob] = await Promise.all(['olo', 'olb'].map((x) => trainer(x)));
    const arena = await read(detail, publish(org.cookie, { startsOn: '2026-12-05', stake: 30 }));
    await read(detail, joinBy(bob, arena.code));
    expect((await leave(org, arena.id, true)).status).toBe(204);
    expect(await get(detail, bob, `/arenas/${arena.id}`)).toMatchObject({
      state: 'cancelled',
      result: { cancelled: 'organizer', payout: 30, stake: 30 },
    });
    expect(await get(overview, bob, '/arenas')).toMatchObject({ free: 100, reserved: 0 });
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
    const waiting = await get(detail, org, `/arenas/${arena.id}`);
    expect(waiting).toMatchObject({ state: 'waiting', canCancel: false });
    expect(waiting.people.find((p) => p.you)?.organizer).toBe(true);
    const orgNow = await signIn(org.who);
    const refused = await send(orgNow, 'POST', `/arenas/${arena.id}/cancel`);
    expect([refused.status, await refused.json()]).toEqual([409, { problem: 'started' }]);
    expect((await leave({ cookie: orgNow }, arena.id, true)).status).toBe(204);
    expect(await get(overview, org, '/arenas')).toMatchObject({ free: 100, reserved: 0, mine: [] });
    expect(await get(detail, bob, `/arenas/${arena.id}`)).toMatchObject({
      state: 'waiting',
      joined: 1,
    });
    expect((await publish(orgNow, { startsOn: '2026-12-05' })).status).toBe(200);
  });

  it('cancels an arena its last member leaves or deletes their account from after it started somewhere', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    at('2026-11-26T09:00:00Z');
    const [leaver, deleter, bob] = await Promise.all(['ema', 'emb', 'emc'].map((x) => trainer(x)));
    const { free } = await get(overview, leaver, '/arenas');
    const left = await read(detail, publish(leaver.cookie, { startsOn: '2026-11-27', stake: 5 }));
    const deleted = await read(detail, publish(deleter.cookie, { startsOn: '2026-11-27' }));
    at('2026-11-26T15:00:00Z');
    expect((await leave(leaver, left.id, true)).status).toBe(204);
    const deleting = await call('/account', {
      method: 'DELETE',
      headers: { cookie: await signIn(deleter.who) },
    });
    expect(deleting.status).toBe(204);
    const codes = (await read(publicList, call('/arenas/public'))).listed.map((row) => row.code);
    expect(codes).not.toContain(left.code);
    expect(codes).not.toContain(deleted.code);
    for (const arena of [left, deleted]) {
      expect(await get(invite, bob, `/arenas/invite/${arena.code}`)).toMatchObject({
        problem: 'cancelled',
      });
    }
    expect(await get(overview, leaver, '/arenas')).toMatchObject({ free, reserved: 0 });
  });

  it('keeps an arena open for day-one joiners when its last member deletes their account after it started everywhere', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    at('2026-11-26T09:00:00Z');
    const [deleter, bob] = await Promise.all(['emd', 'eme'].map((x) => trainer(x)));
    const arena = await read(detail, publish(deleter.cookie, { startsOn: '2026-11-27' }));
    at('2026-11-27T15:00:00Z');
    const deleting = await call('/account', {
      method: 'DELETE',
      headers: { cookie: await signIn(deleter.who) },
    });
    expect(deleting.status).toBe(204);
    expect(await get(invite, bob, `/arenas/invite/${arena.code}`)).toMatchObject({
      problem: null,
    });
  });

  it('quotes free karma on an invite after settling what the caller has due, holding a refund back until its day on the phone', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    at('2026-12-01T12:00:00Z');
    const [joiner, other] = await Promise.all(['iva', 'ivb'].map((x) => trainer(x)));
    await read(detail, publish(joiner.cookie, { startsOn: '2026-12-02', stake: 100 }));
    const next = await read(detail, publish(other.cookie, { startsOn: '2026-12-05', stake: 100 }));
    at('2026-12-03T12:00:00Z');
    expect(await get(invite, joiner, `/arenas/invite/${next.code}`)).toMatchObject({
      problem: 'karma',
      free: 0,
    });
    at('2026-12-04T12:00:00Z');
    expect(await get(invite, joiner, `/arenas/invite/${next.code}`)).toMatchObject({
      problem: null,
      free: 100,
    });
  });

  it('starts an arena today, takes joins all through day 1, and cancels one left alone when day 1 ends everywhere', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    at('2026-12-01T15:00:00Z');
    const [tom, una, ola] = await Promise.all(['tom', 'una', 'ola'].map((x) => trainer(x)));
    expect((await publish(tom.cookie, { startsOn: '2026-11-30', days: 1 })).status).toBe(409);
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
      result: { cancelled: 'tooFew', payout: 10, winners: 0 },
    });
    expect(await get(detail, tom, `/arenas/${today.id}`)).toMatchObject({ state: 'running' });
  });

  it('lets people leave by their own phase: waiting gets the stake back, running is out today, after the last day is refused', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    at('2026-12-01T12:00:00Z');
    const [org, bob, cat] = await Promise.all(['lpo', 'lpb', 'lpc'].map((x) => trainer(x)));
    const startsOn = '2026-12-03';
    const arena = await read(detail, publish(org.cookie, { startsOn, days: 1, stake: 10 }));
    for (const who of [bob, cat]) await read(detail, joinBy(who, arena.code));
    expect((await leave(cat, arena.id, false)).status).toBe(204);
    expect(await get(overview, cat, '/arenas')).toMatchObject({ free: 100, reserved: 0, mine: [] });
    expect((await get(detail, org, `/arenas/${arena.id}`)).pot).toBe(20);

    at('2026-12-03T08:00:00Z');
    const bobNow = await signIn(bob.who);
    expect((await leave({ cookie: bobNow }, arena.id, false)).status).toBe(204);
    const gone = await get(detail, bob, `/arenas/${arena.id}`);
    expect(gone.you).toEqual({ status: 'out', today: null });
    expect(gone.people.find((p) => p.you)).toMatchObject({ outDay: 1, left: true });
    expect((await leave({ cookie: bobNow }, arena.id, false)).status).toBe(204);
    expect(
      await push(await signIn(org.who), [arenaRun(arena.id, startsOn), squats(arena.id, startsOn)]),
    ).toMatchObject({ results: [{ ok: true }, { ok: true }] });

    at('2026-12-04T08:00:00Z');
    expect(await get(detail, org, `/arenas/${arena.id}`)).toMatchObject({
      state: 'judging',
      day: null,
      result: null,
    });
    const over = await leave({ cookie: await signIn(org.who) }, arena.id, false);
    expect([over.status, await over.json()]).toEqual([409, { problem: 'over' }]);

    at('2026-12-05T01:00:00Z');
    expect(await get(detail, org, `/arenas/${arena.id}`)).toMatchObject({
      state: 'ended',
      result: { winners: 1, payout: 20, left: false },
    });
    expect((await get(detail, bob, `/arenas/${arena.id}`)).result).toMatchObject({
      outDay: 1,
      left: true,
      payout: 0,
    });
    expect((await leave({ cookie: await signIn(org.who) }, arena.id, false)).status).toBe(409);
  });

  it('closes a fixed arena once nobody is left in, releasing the stakes and the free slot', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    at('2026-12-01T12:00:00Z');
    const [ann, bob] = await Promise.all(['dea', 'deb'].map((x) => trainer(x)));
    revenuecat.customers.set(await idOf(ann.cookie), 'none');
    const arena = await read(
      detail,
      publish(ann.cookie, { startsOn: '2026-12-01', days: 30, stake: 50 }),
    );
    await read(detail, joinBy(bob, arena.code));

    at('2026-12-03T01:00:00Z');
    await settleArenas(open(env), Date.now());
    expect(await get(overview, ann, '/arenas')).toMatchObject({ free: 50, reserved: 0, mine: [] });
    expect(await get(detail, ann, `/arenas/${arena.id}`)).toMatchObject({
      state: 'ended',
      result: { cancelled: null, outDay: 1, payout: 0, winners: 0 },
    });
    expect((await publish(await signIn(ann.who), { startsOn: '2026-12-05' })).status).toBe(200);
  });

  it('closes a fixed arena at the next read or Cron once its last people left, not at the next proof deadline', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    at('2026-12-01T12:00:00Z');
    const [ann, bob, cy] = await Promise.all(['qla', 'qlb', 'qlc'].map((x) => trainer(x)));
    const [read1, cron1] = await Promise.all(
      [ann, cy].map((org) =>
        read(detail, publish(org.cookie, { startsOn: '2026-12-01', stake: 20 })),
      ),
    );
    for (const { code } of [read1, cron1]) await read(detail, joinBy(bob, code));

    const leaving = async (id: string, ...people: Trainer[]) => {
      for (const who of people) {
        expect((await leave({ cookie: await signIn(who.who) }, id, false)).status).toBe(204);
      }
    };
    at('2026-12-02T18:00:00Z');
    await leaving(cron1.id, cy, bob);
    await settleArenas(open(env), Date.now());
    expect(
      await env.DB.prepare('select ended_on, winners from arenas where id = ?')
        .bind(cron1.id)
        .first(),
    ).toEqual({ ended_on: '2026-12-02', winners: 0 });
    await leaving(read1.id, ann, bob);
    expect(await get(overview, ann, '/arenas')).toMatchObject({ reserved: 20, mine: [] });
    expect(await get(detail, ann, `/arenas/${read1.id}`)).toMatchObject({
      state: 'ended',
      result: { cancelled: null, outDay: 2, payout: 0 },
    });
  });

  it('counts a day only on sets received from the start of that local day to noon of the next, after a start on that day, judging an hour after that noon', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    at('2026-12-01T12:00:00Z');
    const [ann, bob, cat, dee, eve, fay, gus, hal, ivy] = await Promise.all(
      ['noa', 'nob', 'noc', 'nod', 'noe', 'nof', 'nog', 'noh', 'noi'].map((x) => trainer(x)),
    );
    const others = [bob, cat, dee, eve, fay, gus, hal, ivy];
    const arena = await read(detail, publish(ann.cookie, { startsOn: '2026-12-03' }));
    for (const who of others) {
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
    expect(early.people.filter((p) => p.outDay !== null).map((p) => p.name)).toEqual(
      [bob, dee, eve, fay, gus].map((who) => who.nickname),
    );
    await sync(
      ivy,
      '2026-12-05T00:00:00Z',
      squats(arena.id, day, { tzOffsetMin: -720, at: Date.parse('2026-12-04T08:00:00Z') }),
    );
    at('2026-12-05T01:00:00Z');
    const judged = await get(detail, ann, `/arenas/${arena.id}`);
    expect(Object.fromEntries(judged.people.map((p) => [p.name, p.outDay]))).toEqual({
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
      [ann, 105],
      [hal, 105],
      [ivy, 105],
      [bob, 95],
      [eve, 95],
      [fay, 95],
      [gus, 95],
    ] as const)
      expect((await get(overview, who, '/arenas')).free).toBe(karma);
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
    expect((await get(overview, joiner, '/arenas')).reserved).toBe(100);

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
          "insert into arena_people (arena_id, user_id, joined_at, joined_on, alias, stake) values (?, ?, ?, '2026-11-01', 0, 0)",
        ).bind(arena.id, `crowd-${arena.id}-${i}`, i),
      ),
    );
    expect(await read(detail, joinBy(last, arena.code))).toMatchObject({ joined: 15 });
    at('2026-12-11T01:00:00Z');
    await settleArenas(open(env), Date.now());
    const ended = await get(detail, org, `/arenas/${arena.id}`);
    expect(ended.people).toHaveLength(15);
    expect(ended.people.filter((p) => p.outDay === 1)).toHaveLength(15);
    expect(ended.result).toMatchObject({ cancelled: null, size: 15, winners: 0 });
    const ids = [arena.id, ...Array.from({ length: 99 }, (_, i) => `other-${i}`)];
    const cookie = await signIn(org.who);
    expect((await send(cookie, 'POST', '/arenas/results/seen', { ids })).status).toBe(204);
    expect((await get(overview, org, '/arenas')).results).toEqual([]);
  });

  it("reads a full arena's plan once for everyone's today", async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    at('2026-12-01T12:00:00Z');
    const org = await trainer('onc');
    const arena = await read(detail, publish(org.cookie, { startsOn: '2026-12-03', size: 15 }));
    await env.DB.batch(
      Array.from({ length: 14 }, (_, i) =>
        env.DB.prepare(
          "insert into arena_people (arena_id, user_id, joined_at, joined_on, alias, stake) values (?, ?, ?, '2026-12-01', ?, 0)",
        ).bind(arena.id, `once-${arena.id}-${i}`, i, i + 1),
      ),
    );
    at('2026-12-03T12:00:00Z');
    const cookie = await signIn(org.who);
    vi.mocked(readChallengePlan).mockClear();
    const shown = await read(detail, call(`/arenas/${arena.id}`, { headers: { cookie } }));
    expect(shown.people.map((p) => p.today)).toEqual(Array(15).fill('pending'));
    expect(readChallengePlan).toHaveBeenCalledTimes(1);
  });

  it('drops a deleted organizer from its running arena and shows its nickname to nobody, before and after the purge', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    at('2026-12-01T12:00:00Z');
    const [org, bob] = await Promise.all(['dla', 'dlb'].map((x) => trainer(x)));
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
      expect(seen.people.map((p) => [p.name, p.alias, p.organizer, p.status])).toEqual([
        [bob.nickname, false, false, 'in'],
      ]);
      expect(JSON.stringify(seen)).not.toContain(org.nickname);
    }
  });

  it('commits no verdict when the roster changed after it was judged, and answers with what is stored', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    at('2026-12-01T12:00:00Z');
    const org = await trainer('rsa');
    const arena = await read(detail, publish(org.cookie, { startsOn: '2026-12-02', stake: 10 }));
    const late = env.DB.prepare(
      "insert into arena_people (arena_id, user_id, joined_at, joined_on, alias, stake) values (?, ?, 1, '2026-11-01', 0, 10)",
    ).bind(arena.id, `late-${arena.id}`);
    const raced = racing(
      (sql) => sql.startsWith('update "arenas"'),
      () => late.run(),
    );
    at('2026-12-03T12:00:00Z');
    const seen = await detailOf(
      open(raced),
      { userId: await idOf(org.cookie), anonymous: false },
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

  it('judges nothing for someone outside the arena', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    at('2026-12-01T12:00:00Z');
    const [org, stranger] = await Promise.all(['nma', 'nmb'].map((x) => trainer(x)));
    const arena = await read(detail, publish(org.cookie, { startsOn: '2026-12-02' }));
    at('2026-12-02T12:00:00Z');
    const cookie = await signIn(stranger.who);
    for (const answered of [
      await call(`/arenas/${arena.id}`, { headers: { cookie } }),
      await leave({ cookie }, arena.id, false),
      await send(cookie, 'POST', `/arenas/${arena.id}/cancel`),
    ]) {
      expect([answered.status, await answered.json()]).toEqual([404, { problem: 'gone' }]);
    }
    const row = await env.DB.prepare('select ended_on from arenas where id = ?')
      .bind(arena.id)
      .first();
    expect(row).toEqual({ ended_on: null });
  });
});
