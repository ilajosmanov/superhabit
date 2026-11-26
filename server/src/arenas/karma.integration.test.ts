import { afterEach, describe, expect, it, vi } from 'vite-plus/test';

import { detail, invite, overview } from '@/arenas/contract';
import { open } from '../db/db';
import {
  arenaRun,
  at,
  get,
  joinBy,
  leave,
  publish,
  racing,
  read,
  send,
  squats,
  trainer,
} from '../__fixtures__/arenas';
import { push } from '../__fixtures__/outbox';
import { call, env, idOf, signIn } from '../__fixtures__/worker';
import { cancel, join, leave as leaveAs } from './store';

async function gift(cookie: string, payout: number, day: string, stake = 0) {
  const userId = await idOf(cookie);
  const id = `gift-${userId}`;
  await env.DB.batch([
    env.DB.prepare(
      "insert into arenas (id, owner_id, code, name, plan, days, daily_total, endless, starts_on, stake, size, ended_on, judged_through, winners) values (?1, 'nobody', ?1, 'Gift', '[]', 1, 0, 0, ?2, ?3, 2, ?2, 1, 1)",
    ).bind(id, day, stake),
    env.DB.prepare(
      'insert into arena_people (arena_id, user_id, joined_at, joined_on, alias, stake, payout, seen_at) values (?, ?, 0, ?, 0, ?, ?, 0)',
    ).bind(id, userId, day, stake, payout),
  ]);
}

describe('karma', () => {
  afterEach(() => void vi.useRealTimers());

  it('keeps a stake reserved through the monthly reset and pays the result on top in the month it lands', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    at('2026-12-20T12:00:00Z');
    const [ann, bob] = await Promise.all(['mna', 'mnb'].map((x) => trainer(x)));
    await gift(ann.cookie, 1000, '2026-12-02');
    const startsOn = '2026-12-31';
    const arena = await read(detail, publish(ann.cookie, { startsOn, days: 1, stake: 100 }));
    await read(detail, joinBy(bob, arena.code));
    expect(await get(overview, ann, '/arenas')).toMatchObject({ free: 1000, reserved: 100 });
    at(`${startsOn}T20:00:00Z`);
    expect(
      await push(await signIn(ann.who), [arenaRun(arena.id, startsOn), squats(arena.id, startsOn)]),
    ).toMatchObject({ results: [{ ok: true }, { ok: true }] });
    expect(await get(overview, ann, '/arenas')).toMatchObject({
      free: 1010,
      reserved: 100,
      tier: 'gold',
    });

    at('2027-01-01T12:00:00Z');
    expect(await get(overview, ann, '/arenas')).toMatchObject({
      free: 300,
      reserved: 100,
      tier: 'silver',
      season: { month: '2027-01', droppedFrom: 'gold' },
    });
    expect(await get(overview, bob, '/arenas')).toMatchObject({ free: 100, reserved: 100 });

    at('2027-01-02T01:00:00Z');
    expect(await get(overview, ann, '/arenas')).toMatchObject({ free: 500, reserved: 0 });
    expect(await get(overview, bob, '/arenas')).toMatchObject({ free: 100, reserved: 0 });
  });

  it('refunds an organizer cancel on the cancel date, and a too-few cancel two days after the start', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    at('2026-12-30T12:00:00Z');
    const [org, lone] = await Promise.all(['rfa', 'rfb'].map((x) => trainer(x)));
    const later = await read(detail, publish(org.cookie, { startsOn: '2027-01-05', stake: 50 }));
    expect(await get(overview, org, '/arenas')).toMatchObject({ free: 50, reserved: 50 });
    expect((await send(org.cookie, 'POST', `/arenas/${later.id}/cancel`)).status).toBe(204);
    expect(await get(overview, org, '/arenas')).toMatchObject({ free: 100, reserved: 0 });

    await read(detail, publish(lone.cookie, { startsOn: '2026-12-30', stake: 50 }));
    at('2026-12-31T13:00:00Z');
    expect(await get(overview, lone, '/arenas')).toMatchObject({
      free: 50,
      reserved: 50,
      results: [{ cancelled: 'tooFew', payout: 50 }],
    });
    at('2027-01-01T12:00:00Z');
    expect(await get(overview, lone, '/arenas')).toMatchObject({ free: 150, reserved: 0 });
  });

  it('lets a stake reserved before the reset be joined against only the free karma after it', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    at('2026-12-20T12:00:00Z');
    const [amy, cy, di, eve] = await Promise.all(
      ['fra', 'frc', 'frd', 'fre'].map((x) => trainer(x)),
    );
    await gift(amy.cookie, 250, '2026-12-02');
    for (const host of [cy, di]) {
      const arena = await read(
        detail,
        publish(host.cookie, { startsOn: '2026-12-31', days: 1, stake: 100 }),
      );
      await read(detail, joinBy(amy, arena.code));
    }
    expect(await get(overview, amy, '/arenas')).toMatchObject({ free: 150, reserved: 200 });

    at('2027-01-01T12:00:00Z');
    const next = await read(
      detail,
      publish(await signIn(eve.who), { startsOn: '2027-01-03', stake: 100 }),
    );
    expect(await get(overview, amy, '/arenas')).toMatchObject({
      free: 100,
      reserved: 200,
      season: { droppedFrom: 'silver' },
    });
    expect(await get(invite, amy, `/arenas/invite/${next.code}`)).toMatchObject({
      free: 100,
      problem: null,
    });
  });

  it('gives a stake staked before the reset back on top of the new month when its member leaves before the start', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    at('2026-12-20T12:00:00Z');
    const [org, bob] = await Promise.all(['lva', 'lvb'].map((x) => trainer(x)));
    await gift(bob.cookie, 340, '2026-12-02');
    const arena = await read(detail, publish(org.cookie, { startsOn: '2027-01-20', stake: 50 }));
    await read(detail, joinBy(bob, arena.code));
    expect(await get(overview, bob, '/arenas')).toMatchObject({ free: 390, reserved: 50 });
    at('2027-01-05T12:00:00Z');
    expect(await get(overview, bob, '/arenas')).toMatchObject({ free: 100, reserved: 50 });
    expect((await leave({ cookie: await signIn(bob.who) }, arena.id, true)).status).toBe(204);
    expect(await get(overview, bob, '/arenas')).toMatchObject({ free: 150, reserved: 0 });
  });

  it('spends no karma twice when its member leaves and rejoins an arena staked before the reset under a join', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    at('2026-12-20T12:00:00Z');
    const [one, two, bob] = await Promise.all(['rja', 'rjb', 'rjc'].map((x) => trainer(x)));
    await gift(bob.cookie, 340, '2026-12-02');
    const first = await read(detail, publish(one.cookie, { startsOn: '2027-01-20', stake: 100 }));
    await read(detail, joinBy(bob, first.code));
    const today = '2027-01-05';
    at(`${today}T12:00:00Z`);
    const second = await read(detail, publish(two.cookie, { startsOn: '2027-01-25', stake: 100 }));
    const bobId = await idOf(bob.cookie);
    const raced = racing(
      (sql) => sql.startsWith('insert into "arena_people"'),
      async () => {
        await leaveAs(open(env), bobId, first.id, today, Date.now(), true);
        await join(open(env), bobId, first.code, today, Date.now());
      },
    );
    await join(open(raced), bobId, second.code, today, Date.now());
    expect(raced.raced()).toBe(true);
    expect((await get(overview, bob, '/arenas')).free).toBeGreaterThanOrEqual(0);
  });

  it('never dates a refund before its stake, so a phone still in the month before cannot let a racing join overspend', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    at('2026-12-01T01:00:00Z');
    const [one, two, bob] = await Promise.all(['rda', 'rdb', 'rdc'].map((x) => trainer(x)));
    const first = await read(detail, publish(one.cookie, { startsOn: '2026-12-10', stake: 40 }));
    const second = await read(detail, publish(two.cookie, { startsOn: '2026-12-10', stake: 60 }));
    const bobId = await idOf(bob.cookie);
    const now = Date.now();
    expect(await join(open(env), bobId, first.code, '2026-12-01', now)).toEqual({ id: first.id });
    const raced = racing(
      (sql) => sql.startsWith('insert into "arena_people"'),
      async () => {
        await leaveAs(open(env), bobId, first.id, '2026-11-30', now, true);
        await join(open(env), bobId, first.code, '2026-12-01', now);
      },
    );
    await join(open(raced), bobId, second.code, '2026-12-01', now);
    expect(raced.raced()).toBe(true);
    const bobOn = async (phoneDate: string) =>
      read(overview, call('/arenas', { headers: { cookie: await signIn(bob.who) }, phoneDate }));
    expect((await bobOn('2026-12-01')).free).toBeGreaterThanOrEqual(0);
  });

  it('refunds a leave from a phone still in the month before on the day the stake was staked', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    at('2026-12-01T01:00:00Z');
    const [org, bob] = await Promise.all(['lda', 'ldb'].map((x) => trainer(x)));
    const arena = await read(detail, publish(org.cookie, { startsOn: '2026-12-10', stake: 40 }));
    const bobId = await idOf(bob.cookie);
    await join(open(env), bobId, arena.code, '2026-12-01', Date.now());
    expect(await leaveAs(open(env), bobId, arena.id, '2026-11-30', Date.now(), true)).toBe('left');
    const bobOn = async (phoneDate: string) =>
      read(overview, call('/arenas', { headers: { cookie: await signIn(bob.who) }, phoneDate }));
    expect(await bobOn('2026-12-01')).toMatchObject({ free: 100, reserved: 0 });
  });

  it('refunds an organizer cancel from the month before on the day its member staked', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    at('2026-12-01T01:00:00Z');
    const [org, bob] = await Promise.all(['oca', 'ocb'].map((x) => trainer(x)));
    const arena = await read(detail, publish(org.cookie, { startsOn: '2026-12-10', stake: 40 }));
    const bobId = await idOf(bob.cookie);
    await join(open(env), bobId, arena.code, '2026-12-01', Date.now());
    expect(
      await cancel(open(env), await idOf(org.cookie), arena.id, '2026-11-30', Date.now()),
    ).toBe('cancelled');
    const bobOn = async (phoneDate: string) =>
      read(overview, call('/arenas', { headers: { cookie: await signIn(bob.who) }, phoneDate }));
    expect(await bobOn('2026-12-01')).toMatchObject({ free: 100, reserved: 0 });
  });

  it("refunds an organizer cancel at once for a member whose phone is still in the month before the organizer's", async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    at('2026-12-20T12:00:00Z');
    const [org, bob] = await Promise.all(['xma', 'xmb'].map((x) => trainer(x)));
    const arena = await read(detail, publish(org.cookie, { startsOn: '2027-01-05', stake: 50 }));
    await read(detail, joinBy(bob, arena.code));
    at('2026-12-31T23:00:00Z');
    const cancelled = await send(
      org.cookie,
      'POST',
      `/arenas/${arena.id}/cancel`,
      undefined,
      '2027-01-01',
    );
    expect(cancelled.status).toBe(204);
    const bobOn = async (phoneDate: string) =>
      read(overview, call('/arenas', { headers: { cookie: await signIn(bob.who) }, phoneDate }));
    expect(await bobOn('2026-12-31')).toMatchObject({ free: 100, reserved: 0 });
    expect(await bobOn('2027-01-01')).toMatchObject({ free: 150, reserved: 0 });
  });

  it('moves a new account from 10 to 15 when it wins 5', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    at('2026-11-06T12:00:00Z');
    const win = await trainer('wfv');
    await gift(win.cookie, 5, '2026-11-03');
    expect((await get(overview, win, '/arenas')).free).toBe(15);
  });

  it('keeps someone who loses their 10 at 10, and adds 10 when they train the next day', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    at('2026-11-05T12:00:00Z');
    const lou = await trainer('lst');
    await gift(lou.cookie, 0, '2026-11-03', 10);
    expect((await get(overview, lou, '/arenas')).free).toBe(10);
    at('2026-11-06T12:00:00Z');
    expect(await push(await signIn(lou.who), [squats('none', '2026-11-06')])).toMatchObject({
      results: [{ ok: true }],
    });
    expect((await get(overview, lou, '/arenas')).free).toBe(20);
  });

  it('starts a new account at 10, and counts a workout sent before noon next day in its own zone when the clocks go back', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    at('2026-11-01T04:30:00Z');
    const ned = await trainer('dst');
    expect((await get(overview, ned, '/arenas')).free).toBe(10);
    at('2026-11-02T16:30:00Z');
    const york = { tz: 'America/New_York', id: 'york' };
    expect(
      await push(await signIn(ned.who), [
        squats('none', '2026-11-01', {
          ...york,
          id: 'york-1',
          tzOffsetMin: -240,
          at: Date.parse('2026-11-01T04:30:00Z'),
        }),
        squats('none', '2026-11-02', {
          ...york,
          id: 'york-2',
          tzOffsetMin: -300,
          at: Date.parse('2026-11-02T14:00:00Z'),
        }),
      ]),
    ).toMatchObject({ results: [{ ok: true }, { ok: true }] });
    expect((await get(overview, ned, '/arenas')).free).toBe(30);
  });
});
