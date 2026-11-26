import { afterEach, describe, expect, it, vi } from 'vite-plus/test';

import { detail, invite, overview, publicList } from '@/arenas/contract';
import { at, get, joinBy, nickname, publish, read, send, trainer } from '../__fixtures__/arenas';
import { anonymously, call, env, idOf, signIn, someone } from '../__fixtures__/worker';
import { ALIASES } from './aliases';

const answer = async (response: Response | Promise<Response>) => {
  const answered = await response;
  return [answered.status, await answered.json()];
};

describe('arena links and the public list', () => {
  afterEach(() => void vi.useRealTimers());

  it('lists open public arenas to everyone by start, never private, full, started, cancelled or joined ones', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    at('2026-12-01T12:00:00Z');
    const [org, two, bob, cy] = await Promise.all(
      ['lso', 'lst', 'lsb', 'lsc'].map((x) => trainer(x)),
    );
    const made = async (who: typeof org, settings: object) => {
      const arena = await read(detail, publish(who.cookie, settings));
      return { ...arena, who };
    };
    const later = await made(org, { startsOn: '2026-12-09' });
    const sooner = await made(two, { startsOn: '2026-12-03' });
    const today = await made(bob, { startsOn: '2026-12-01' });
    const secret = await made(cy, { startsOn: '2026-12-02', public: false });
    const full = await made(await trainer('lsf'), { startsOn: '2026-12-04', size: 2 });
    const cancelled = await made(await trainer('lsx'), { startsOn: '2026-12-05' });
    await read(detail, joinBy(await trainer('lsj'), full.code));
    expect(
      (await send(cancelled.who.cookie, 'POST', `/arenas/${cancelled.id}/cancel`)).status,
    ).toBe(204);
    const host = cancelled.people.find((p) => p.organizer);
    expect(host?.you).toBe(true);
    const ours = new Set([later, sooner, today, secret, full, cancelled].map((a) => a.code));
    const listedTo = async (cookie: string, phoneDate?: string) =>
      (await read(overview, call('/arenas', { headers: { cookie }, phoneDate }))).listed
        .filter((row) => ours.has(row.code))
        .map((row) => row.code);

    const anon = await anonymously();
    expect(await listedTo(anon)).toEqual([today.code, sooner.code, later.code]);
    expect(await listedTo(cy.cookie)).toEqual([today.code, sooner.code, later.code]);
    expect(await listedTo(bob.cookie)).toEqual([sooner.code, later.code]);
    expect(await listedTo(cy.cookie, '2026-12-02')).toEqual([sooner.code, later.code]);
    const publicTo = async (headers: Record<string, string>) =>
      (await read(publicList, call('/arenas/public', { headers }))).listed
        .filter((row) => ours.has(row.code))
        .map((row) => row.code);
    expect(await publicTo({})).toEqual([today.code, sooner.code, later.code]);
    expect(await publicTo({ cookie: bob.cookie })).toEqual([sooner.code, later.code]);
    for (const path of ['/arenas/public', '/arenas']) {
      const sent = await (
        await call(path, { headers: { cookie: anon } })
      ).json<{
        listed: object[];
      }>();
      expect(sent.listed.filter((r) => 'plan' in r)).toEqual([]);
    }
    expect(await answer(call('/arenas/public', { phoneDate: null }))).toEqual([
      400,
      { problem: 'clock' },
    ]);
    const row = (await read(overview, call('/arenas', { headers: { cookie: anon } }))).listed.find(
      (r) => r.code === later.code,
    );
    expect(row).toEqual({
      code: later.code,
      name: 'Squat week',
      days: 7,
      dailyTotal: false,
      endless: false,
      public: true,
      startsOn: '2026-12-09',
      stake: 5,
      size: 10,
      joined: 1,
    });

    expect(
      await read(
        invite,
        call(`/arenas/invite/${secret.code}`, { headers: { cookie: bob.cookie } }),
      ),
    ).toMatchObject({ public: false, member: false, problem: null });
    expect(await read(detail, joinBy(bob, secret.code))).toMatchObject({ joined: 2 });
    expect(await answer(joinBy(bob, 'no-such-code'))).toEqual([404, { problem: 'gone' }]);
  });

  it('shows an anonymous reader any arena by its link under stable aliases, with no nickname or account id anywhere, and asks it to sign in to join or publish', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    at('2026-12-01T12:00:00Z');
    const [org, bob, cy] = await Promise.all(['ano', 'anb', 'anc'].map((x) => trainer(x)));
    const shown = await read(
      detail,
      publish(org.cookie, { startsOn: '2026-12-03', public: false }),
    );
    for (const who of [bob, cy]) await read(detail, joinBy(who, shown.code));
    const secrets = [
      org.nickname,
      bob.nickname,
      cy.nickname,
      ...(await Promise.all([org, bob, cy].map((who) => idOf(who.cookie)))),
    ];

    const anon = await anonymously();
    const page = await call(`/arenas/invite/${shown.code}`, { headers: { cookie: anon } });
    const text = await page.text();
    for (const secret of secrets) expect(text).not.toContain(secret);
    const seen = invite.parse(JSON.parse(text));
    expect(seen).toMatchObject({ member: false, problem: 'signIn', joined: 3, public: false });
    expect(seen.people.every((p) => p.alias && !p.you && ALIASES.includes(p.name))).toBe(true);
    expect(new Set(seen.people.map((p) => p.name)).size).toBe(3);
    expect(seen.people.map((p) => p.organizer)).toEqual([true, false, false]);
    const again = await read(
      invite,
      call(`/arenas/invite/${shown.code}`, { headers: { cookie: await anonymously() } }),
    );
    expect(again.people.map((p) => p.name)).toEqual(seen.people.map((p) => p.name));

    const fresh = await call(`/arenas/invite/${shown.code}`);
    const freshText = await fresh.text();
    for (const secret of secrets) expect(freshText).not.toContain(secret);
    expect(invite.parse(JSON.parse(freshText))).toEqual({ ...seen, free: 0 });

    for (const path of ['/arenas', '/arenas/public']) {
      const listing = await (await call(path, { headers: { cookie: anon } })).text();
      for (const secret of secrets) expect(listing).not.toContain(secret);
    }

    const signedIn = await get(invite, await trainer('and'), `/arenas/invite/${shown.code}`);
    expect(signedIn.people.map((p) => [p.name, p.alias])).toEqual([
      [org.nickname, false],
      [bob.nickname, false],
      [cy.nickname, false],
    ]);
    expect(signedIn.problem).toBeNull();

    for (const refused of [
      publish(anon),
      send(anon, 'POST', `/arenas/invite/${shown.code}/join`),
    ]) {
      expect(await answer(refused)).toEqual([403, { problem: 'signIn' }]);
    }
    expect((await send('', 'POST', `/arenas/invite/${shown.code}/join`)).status).toBe(401);
    expect((await call('/arenas')).status).toBe(401);
  });

  it('asks a signed-in account with no nickname to take one before it joins, like publishing', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    at('2026-12-20T12:00:00Z');
    const org = await trainer('nna');
    const arena = await read(detail, publish(org.cookie, { startsOn: '2026-12-22' }));
    const cookie = await signIn({ sub: 'google-nameless-j', email: 'nj@example.com', name: 'N' });
    const shown = await read(invite, call(`/arenas/invite/${arena.code}`, { headers: { cookie } }));
    expect(shown).toMatchObject({ problem: 'nickname', member: false });
    expect(await answer(send(cookie, 'POST', `/arenas/invite/${arena.code}/join`))).toEqual([
      409,
      { problem: 'nickname' },
    ]);
    expect((await get(invite, org, `/arenas/invite/${arena.code}`)).joined).toBe(1);
  });

  it('limits reads without a session by the caller address', async () => {
    const from = async (ip: string) =>
      (await call('/arenas/public', { headers: { 'cf-connecting-ip': ip } })).status;
    const statuses = [];
    for (let i = 0; i < 61; i++) statuses.push(await from('203.0.113.7'));
    expect([statuses.at(-2), statuses.at(-1), await from('203.0.113.8')]).toEqual([200, 429, 200]);
  });

  it('lets an account whose deletion stopped half-way take no name, only delete again', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    at('2026-12-01T12:00:00Z');
    const bob = await trainer('pdb');
    const unnamed = await someone();
    await env.DB.prepare('insert into deletions (user_id, requested_at) values (?, ?)')
      .bind(unnamed.id, Date.now())
      .run();
    expect((await nickname(unnamed.cookie, 'pdo.unnamed')).status).toBe(401);
    const claimed = await call('/nickname/check?name=pdo.unnamed', {
      headers: { cookie: bob.cookie },
    });
    expect(await claimed.json()).toMatchObject({ free: true });
    const deleting = call('/account', { method: 'DELETE', headers: { cookie: unnamed.cookie } });
    expect((await deleting).status).toBe(204);
  });
});
