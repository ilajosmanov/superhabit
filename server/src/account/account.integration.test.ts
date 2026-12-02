import { readFileSync } from 'node:fs';
import { is } from 'drizzle-orm';
import { getTableConfig, SQLiteTable } from 'drizzle-orm/sqlite-core';
import { describe, expect, it, vi } from 'vite-plus/test';

import * as schema from '../db/schema';
import { nickname, publish, send } from '../__fixtures__/arenas';
import { backUp, create, done, freeze, join, push } from '../__fixtures__/outbox';
import { trace } from '../__fixtures__/trace';
import {
  anonymously,
  ann,
  call,
  coachReview,
  carl,
  consent,
  dee,
  env,
  midnightCron,
  putVideo,
  videoKey,
  idOf,
  me,
  passedBeforeLimit,
  signIn,
  someone,
} from '../__fixtures__/worker';

const accountTables = Object.values(schema)
  .filter((table) => is(table, SQLiteTable))
  .map(getTableConfig)
  .filter(({ name, columns }) => name !== 'deletions' && columns.some((c) => c.name === 'user_id'))
  .map(({ name }) => name);
const rowsOf = async (userId: string) =>
  Object.fromEntries(
    await Promise.all(
      accountTables.map(async (table) => {
        const { results } = await env.DB.prepare(`select * from ${table} where user_id = ?`)
          .bind(userId)
          .all();
        return [table, results.length] as const;
      }),
    ),
  );

describe('account', () => {
  it('deletes an account: signed out everywhere, a new account on return, the rest purged by the Cron', async () => {
    const phone = await signIn(carl);
    const tablet = await signIn(carl);
    const deleted = await idOf(phone);
    expect(
      (
        await consent(phone, {
          kind: 'traces',
          policyVersion: '2026-02-01',
          granted: true,
          delivery: { installId: crypto.randomUUID(), sequence: 1 },
        })
      ).status,
    ).toBe(204);
    await push(phone, [
      create('c1', 'c1-v1'),
      join('r1', 'c1'),
      done('w1', 'r1', ['s1']),
      freeze('2026-11-10'),
      backUp(true),
    ]);
    await call('/traces/s1', { method: 'PUT', headers: { cookie: phone }, body: trace('s1') });
    const link = await call('/videos/s1/0.mp4/upload?size=8', {
      method: 'POST',
      headers: { cookie: phone },
    });
    expect(link.status).toBe(200);
    const { url } = await link.json<{ url: string }>();
    expect((await putVideo(url, new Uint8Array(8))).status).toBe(200);
    expect(
      (await call('/videos/s1/0.mp4', { method: 'PUT', headers: { cookie: phone } })).status,
    ).toBe(204);
    await call('/sync?after=0', { headers: { cookie: phone } });
    await nickname(phone, 'carl.deleted');
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(Date.parse('2026-12-01T12:00:00Z'));
    const published = await publish(phone, { startsOn: '2026-12-03' });
    const host = await someone();
    await nickname(host.cookie, 'carl.host');
    const hosted = await publish(host.cookie, { startsOn: '2026-12-03' });
    const { id, code } = await hosted.json<{ id: string; code: string }>();
    const joined = await send(phone, 'POST', `/arenas/invite/${code}/join`);
    const left = await send(phone, 'POST', `/arenas/${id}/leave`, { refund: true });
    vi.useRealTimers();
    expect([published.status, hosted.status, joined.status, left.status]).toEqual([
      200, 200, 200, 204,
    ]);
    await coachReview(deleted);
    await midnightCron();
    for (const [table, n] of Object.entries(await rowsOf(deleted)))
      expect(n, table).toBeGreaterThan(0);
    const annPhone = await signIn(ann);
    await consent(annPhone, { kind: 'video', policyVersion: '2026-02-01', granted: true });

    const deleting = call('/account', {
      method: 'DELETE',
      headers: { cookie: phone },
      phoneDate: null,
    });
    expect((await deleting).status).toBe(204);
    expect(await me(phone)).toBe(401);
    expect(await me(tablet)).toBe(401);
    const back = await signIn(carl);
    expect(await me(back)).toMatchObject({ name: 'Carl Ito', consents: [] });
    expect(await idOf(back)).not.toBe(deleted);
    const nameCheck = await call('/nickname/check?name=CARL.DELETED', {
      headers: { cookie: back },
    });
    expect(await nameCheck.json()).toMatchObject({ free: true });
    expect((await nickname(back, 'carl.deleted')).status).toBe(204);

    const remaining = await rowsOf(deleted);
    expect(remaining.consents).toBe(1);
    expect(remaining.consent_deliveries).toBe(0);
    expect((await rowsOf(deleted)).videos).toBe(0);
    expect(await env.VIDEOS.head(videoKey(url))).not.toBeNull();
    await midnightCron();
    expect(await rowsOf(deleted)).toEqual(Object.fromEntries(accountTables.map((t) => [t, 0])));
    expect(await env.VIDEOS.head(videoKey(url))).toBeNull();
    expect(await me(annPhone)).toMatchObject({
      consents: [{ kind: 'video', policyVersion: '2026-02-01', grantedAt: expect.any(Number) }],
    });
  });

  it('shows the privacy policy the app asks consent for, and nothing can run on it', async () => {
    const app = readFileSync(new URL('../../../src/storage/consent.ts', import.meta.url), 'utf8');
    const version = /POLICY_VERSION = '([^']+)'/.exec(app)?.[1];
    const page = await call('/privacy');
    expect(page.status).toBe(200);
    expect(page.headers.get('content-security-policy')).toContain("default-src 'none'");
    expect(await page.text()).toContain(`<meta name="version" content="${version}"`);

    const terms = await call('/terms');
    expect(terms.status).toBe(200);
    expect(terms.headers.get('content-security-policy')).toContain("default-src 'none'");
    expect(await terms.text()).toContain('RepRepGo Pro');
  });

  it('deletes from a browser: Google asks which account, then Delete signs out and deletes', async () => {
    const page = await call('/delete');
    expect(page.headers.get('content-security-policy')).toContain("frame-ancestors 'none'");
    expect(await page.text()).toContain('Sign in with Google');

    const fromHere = { origin: env.BETTER_AUTH_URL };
    expect((await call('/delete/google', { method: 'POST' })).status).toBe(403);
    const toGoogle = await call('/delete/google', { method: 'POST', headers: fromHere });
    expect(toGoogle.status).toBe(303);
    const google = new URL(toGoogle.headers.get('location') ?? '');
    expect(google.host).toBe('accounts.google.com');
    expect(google.searchParams.get('prompt')).toBe('select_account');
    expect(google.searchParams.get('redirect_uri')).toBe(
      `${env.BETTER_AUTH_URL}/api/auth/callback/google`,
    );
    expect(toGoogle.headers.getSetCookie().length).toBeGreaterThan(0);

    const browser = await signIn(dee);
    const signedInPage = await (await call('/delete', { headers: { cookie: browser } })).text();
    expect(signedInPage).toContain('Dee Roy');
    const deeId = /name="account" value="([^"]+)"/.exec(signedInPage)?.[1] ?? '';
    expect(deeId).toBe(await idOf(browser));
    const form = (account: string) => new URLSearchParams({ account });
    const elsewhere = { cookie: browser, origin: 'https://evil.example' };
    expect(
      (await call('/delete', { method: 'POST', headers: elsewhere, body: form(deeId) })).status,
    ).toBe(403);
    const stale = await call('/delete', {
      method: 'POST',
      headers: { ...fromHere, cookie: browser },
      body: form('ann-from-before'),
    });
    expect(await stale.text()).toContain('switched accounts');
    expect(await idOf(browser)).toBe(deeId);
    const done = await call('/delete', {
      method: 'POST',
      headers: { ...fromHere, cookie: browser },
      body: form(deeId),
    });
    expect(await done.text()).toContain('Your account is deleted');
    expect(await me(browser)).toBe(401);
  });

  it('deletes an anonymous account by its deletion code, and nothing else', async () => {
    const anon = await anonymously();
    const code = await idOf(anon);
    const google = await signIn(ann);
    const byCode = (value: string) =>
      call('/delete/code', {
        method: 'POST',
        headers: { origin: env.BETTER_AUTH_URL },
        body: new URLSearchParams({ code: value }),
      });
    expect(await (await call('/delete')).text()).toContain('deletion code');

    expect(await (await byCode(await idOf(google))).text()).toContain('That code doesn');
    expect(await me(google)).toMatchObject({ name: 'Ann Lee' });
    expect(await (await byCode(`${code}x`)).text()).toContain('That code doesn');
    expect(await (await byCode(` ${code} `)).text()).toContain('Your account is deleted');
    expect(await me(anon)).toBe(401);
    const deleted = await env.DB.prepare('select 1 as yes from deletions where user_id = ?')
      .bind(code)
      .first();
    expect(deleted).toEqual({ yes: 1 });
  });

  it('tells a phone whose session went whether its account was deleted, so a deleted history stays deleted', async () => {
    const cookie = await anonymously();
    const id = await idOf(cookie);
    const deleted = async () =>
      (
        await call('/deleted', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ id }),
        })
      ).json();
    expect(await deleted()).toEqual({ deleted: false });
    await call('/account', { method: 'DELETE', headers: { cookie } });
    expect(await deleted()).toEqual({ deleted: true });
  });

  it('deletes anonymous accounts a year away, through the Cron', async () => {
    const away = await anonymously();
    const awayId = await idOf(away);
    const back = await idOf(await anonymously());
    const fresh = await idOf(await anonymously());
    const google = await signIn(dee);
    const googleId = await idOf(google);
    await consent(away, { kind: 'traces', policyVersion: '2026-02-01', granted: true });
    await push(away, [done('away-w', null, ['away-s'])]);
    await env.DB.prepare('update user set created_at = ? where id in (?, ?, ?)')
      .bind(Date.parse('2025-01-01T00:00:00Z'), awayId, back, googleId)
      .run();
    await env.DB.prepare('update session set expires_at = ? where user_id in (?, ?)')
      .bind(Date.parse('2026-11-01T00:00:00Z'), awayId, googleId)
      .run();
    await env.DB.prepare('delete from session where user_id = ?').bind(fresh).run();

    await midnightCron();
    expect(await me(away)).toBe(401);
    await midnightCron();
    expect(await rowsOf(awayId)).toEqual(Object.fromEntries(accountTables.map((t) => [t, 0])));
    const left = async (id: string) =>
      (await env.DB.prepare('select 1 as yes from user where id = ?').bind(id).first()) !== null;
    expect(await Promise.all([awayId, back, fresh, googleId].map(left))).toEqual([
      false,
      true,
      true,
      true,
    ]);
  });

  it('purges a deleted account for a week, then leaves its tombstone be', async () => {
    const DAY = 24 * 60 * 60_000;
    const now = Date.now();
    const tombstones = [
      ['purged-last-month', now - 30 * DAY, now - 29 * DAY],
      ['never-purged', now - 30 * DAY, null],
      ['purged-yesterday', now - 2 * DAY, now - DAY],
    ] as const;
    for (const [userId, requestedAt, purgedAt] of tombstones) {
      await env.DB.batch([
        env.DB.prepare(
          'insert into deletions (user_id, requested_at, purged_at) values (?, ?, ?)',
        ).bind(userId, requestedAt, purgedAt),
        env.DB.prepare('insert into pro_until (user_id, until) values (?, 0)').bind(userId),
      ]);
    }
    await midnightCron();
    const { results } = await env.DB.prepare(
      'select user_id from pro_until where user_id in (?, ?, ?)',
    )
      .bind(...tombstones.map(([userId]) => userId))
      .all();
    expect(results).toEqual([{ user_id: 'purged-last-month' }]);
  });

  it('tells the phone to ask before telling Meta everywhere but the US, and where the country is unknown', async () => {
    const cookie = await anonymously();
    const me = async (country?: string) =>
      (await call('/me', { headers: { cookie }, cf: country ? { country } : undefined })).json();
    expect(await me('US')).toMatchObject({ asksAds: false });
    expect(await me('GB')).toMatchObject({ asksAds: true });
    expect(await me('DE')).toMatchObject({ asksAds: true });
    expect(await me()).toMatchObject({ asksAds: true });
  });

  it('refuses a deletion form over 4 KB, and answers 60 account reads a minute', async () => {
    const fromHere = { origin: env.BETTER_AUTH_URL };
    const padded = new URLSearchParams({ account: 'x', note: 'x'.repeat(4096) });
    for (const path of ['/delete', '/delete/code', '/delete/sign-out']) {
      const response = await call(path, { method: 'POST', headers: fromHere, body: padded });
      expect(response.status, path).toBe(413);
    }
    const { cookie } = await someone();
    const passed = await passedBeforeLimit(async () => {
      const you = await me(cookie);
      return typeof you === 'number' ? you : 200;
    }, 60);
    expect(passed).toBeGreaterThanOrEqual(59);
    expect(passed).toBeLessThanOrEqual(120);
  });
});
