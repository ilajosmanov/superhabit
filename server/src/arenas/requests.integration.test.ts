import { afterEach, describe, expect, it, vi } from 'vite-plus/test';

import { detail, invite, overview } from '@/arenas/contract';
import {
  arena as settings,
  at,
  get,
  joinBy,
  leave,
  publish,
  racing,
  read,
  send,
  trainer,
} from '../__fixtures__/arenas';
import { call, signIn } from '../__fixtures__/worker';

const answer = async (response: Response | Promise<Response>) => {
  const answered = await response;
  return [answered.status, await answered.json()];
};

describe('arena requests', () => {
  afterEach(() => void vi.useRealTimers());

  it("takes today from the phone's date when it is a date somewhere on Earth now", async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    at('2026-12-02T03:00:00Z');
    const ann = await trainer('pdt');
    const today = send(
      ann.cookie,
      'POST',
      '/arenas',
      settings({ startsOn: '2026-12-01' }),
      '2026-12-01',
    );
    expect(await read(detail, today)).toMatchObject({ state: 'running', day: 1 });
    for (const phoneDate of [null, '2026-11-30', '2026-12-03', '2026-12-32', 'yesterday']) {
      const asked = call('/arenas', { headers: { cookie: ann.cookie }, phoneDate });
      expect(await answer(asked), String(phoneDate)).toEqual([400, { problem: 'clock' }]);
    }
    expect((await call('/arenas', { headers: { cookie: ann.cookie } })).status).toBe(200);
    const deleting = (phoneDate: string | null) =>
      call('/account', { method: 'DELETE', headers: { cookie: ann.cookie }, phoneDate });
    expect(await answer(deleting('yesterday'))).toEqual([400, { problem: 'clock' }]);
    expect((await deleting(null)).status).toBe(204);
  });

  it('answers a join or publish that landed with the arena, even when the phone date expired while it was written', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    at('2026-12-02T11:00:00Z');
    const [ann, bob] = await Promise.all(['pea', 'peb'].map((x) => trainer(x)));
    const lateEvening = '2026-12-01';
    const created = await read(detail, publish(ann.cookie, { startsOn: '2026-12-03' }));
    at('2026-12-02T11:59:00Z');
    const expiring = (table: string) =>
      racing(
        (sql) => sql.startsWith(`insert into "${table}"`),
        async () => at('2026-12-02T12:01:00Z'),
      );
    const joining = expiring('arena_people');
    const joined = call(
      `/arenas/invite/${created.code}/join`,
      { method: 'POST', headers: { cookie: bob.cookie }, phoneDate: lateEvening },
      joining,
    );
    expect(await read(detail, joined)).toMatchObject({ id: created.id, joined: 2 });
    expect(joining.raced()).toBe(true);

    at('2026-12-02T11:59:00Z');
    const publishing = expiring('arenas');
    const own = settings({ startsOn: '2026-12-03' });
    const published = call(
      '/arenas',
      {
        method: 'POST',
        headers: { cookie: bob.cookie, 'content-type': 'application/json' },
        body: JSON.stringify(own),
        phoneDate: lateEvening,
      },
      publishing,
    );
    expect(await read(detail, published)).toMatchObject({ id: own.id });
    expect(publishing.raced()).toBe(true);
  });

  it('publishes one arena per id: a retry answers the same arena and stake, another owner is refused the id', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    at('2026-12-01T12:00:00Z');
    const [ann, bob] = await Promise.all(['pra', 'prb'].map((x) => trainer(x)));
    const once = settings({ startsOn: '2026-12-02', stake: 40 });
    const sent = () => send(ann.cookie, 'POST', '/arenas', once);
    const [first, second] = await Promise.all([read(detail, sent()), read(detail, sent())]);
    expect(second).toEqual(first);
    expect(first.id).toBe(once.id);
    expect(await get(overview, ann, '/arenas')).toMatchObject({
      reserved: 40,
      mine: [{ id: once.id }],
    });

    at('2026-12-03T12:00:00Z');
    const late = await read(detail, send(await signIn(ann.who), 'POST', '/arenas', once));
    expect(late).toMatchObject({ id: once.id, code: first.code, joined: 1 });
    expect(await answer(send(bob.cookie, 'POST', '/arenas', once))).toEqual([
      409,
      { problem: 'taken' },
    ]);
  });

  it('keeps the last seat empty when a publish retry arrives after the organizer left', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    at('2026-11-26T15:00:00Z');
    const organizer = await trainer('pre');
    const { free } = await get(overview, organizer, '/arenas');
    const input = settings({ startsOn: '2026-11-27', stake: 5 });
    const finishFirstPublish = async () => {
      const first = await read(detail, send(organizer.cookie, 'POST', '/arenas', input));
      expect((await leave(organizer, first.id, true)).status).toBe(204);
      return first.code;
    };
    const first = Promise.withResolvers<string>();
    const delayed = racing(
      (sql) => sql.startsWith('insert into "arenas"'),
      async () => first.resolve(await finishFirstPublish()),
    );
    await call(
      '/arenas',
      {
        method: 'POST',
        headers: { cookie: organizer.cookie, 'content-type': 'application/json' },
        body: JSON.stringify(input),
      },
      delayed,
    );
    expect(delayed.raced()).toBe(true);
    const code = await first.promise;
    expect(await read(invite, call(`/arenas/invite/${code}`))).toMatchObject({
      problem: 'cancelled',
      joined: 0,
      pot: 0,
    });
    expect(await get(overview, organizer, '/arenas')).toMatchObject({ free, reserved: 0 });
  });

  it('refuses a leave that promised the stake back once the arena has started, changing nothing', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    at('2026-12-01T12:00:00Z');
    const [ann, bob] = await Promise.all(['lra', 'lrb'].map((x) => trainer(x)));
    const arena = await read(detail, publish(ann.cookie, { startsOn: '2026-12-03', stake: 50 }));
    await read(detail, joinBy(bob, arena.code));
    at('2026-12-02T23:59:00Z');
    expect((await get(detail, bob, `/arenas/${arena.id}`)).state).toBe('waiting');

    at('2026-12-03T00:01:00Z');
    const phone = { cookie: await signIn(bob.who) };
    expect(await answer(leave(phone, arena.id, true))).toEqual([409, { problem: 'started' }]);
    expect(await get(detail, bob, `/arenas/${arena.id}`)).toMatchObject({
      you: { status: 'in' },
      pot: 100,
    });
    expect((await get(overview, bob, '/arenas')).reserved).toBe(50);
    expect((await leave(phone, arena.id, false)).status).toBe(204);
    expect(await get(detail, bob, `/arenas/${arena.id}`)).toMatchObject({
      you: { status: 'out' },
      pot: 100,
    });
  });

  it('shows as faces the other people still in, never the caller', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    at('2026-12-01T12:00:00Z');
    const [ann, bob, cy] = await Promise.all(['fca', 'fcb', 'fcc'].map((x) => trainer(x)));
    const arena = await read(detail, publish(ann.cookie, { startsOn: '2026-12-03' }));
    for (const [minute, who] of [bob, cy].entries()) {
      at(`2026-12-01T12:0${minute + 1}:00Z`);
      await read(detail, joinBy(who, arena.code));
    }
    at('2026-12-03T12:00:00Z');
    expect((await leave({ cookie: await signIn(cy.who) }, arena.id, false)).status).toBe(204);
    expect((await get(overview, ann, '/arenas')).mine).toMatchObject([
      { stillIn: 2, faces: [bob.nickname] },
    ]);
    expect((await get(detail, cy, `/arenas/${arena.id}`)).faces).toEqual([
      ann.nickname,
      bob.nickname,
    ]);
  });
});
