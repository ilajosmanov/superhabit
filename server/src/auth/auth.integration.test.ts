import { describe, expect, it } from 'vite-plus/test';

import {
  anonymously,
  ann,
  bob,
  call,
  consent,
  dee,
  env,
  googleToken,
  idOf,
  ipOf,
  me,
  passedBeforeLimit,
  signIn,
  someone,
  trySignIn,
} from '../__fixtures__/worker';

describe('sign-in', () => {
  it('signs you in with a Google ID token and knows you again on the next sign-in', async () => {
    const first = await signIn(ann);
    expect(await me(first)).toMatchObject({
      name: 'Ann Lee',
      image: 'https://lh3.googleusercontent.com/google-ann',
      consents: [],
    });
    expect(await idOf(await signIn(ann))).toBe(await idOf(first));
  });

  it('refuses a token made for another app, and every route without a session', async () => {
    const elsewhere = await googleToken(ann, 'another-app.apps.googleusercontent.com');
    expect(await trySignIn(elsewhere, ipOf(ann))).toBeNull();
    expect(await me('')).toBe(401);
    const change = { kind: 'traces', policyVersion: '2026-02-01', granted: true };
    expect((await consent('', change)).status).toBe(401);
    const upload = { method: 'PUT', body: new Uint8Array(9 * 1024 * 1024) };
    expect((await call('/traces/set-1', upload)).status).toBe(401);
    expect((await call('/sync', { ...upload, method: 'POST' })).status).toBe(401);
  });

  it('lets the app sign out, and refuses the same request from a web page', async () => {
    const cookie = await signIn(dee);
    const signOut = (origin: Record<string, string>) =>
      call('/api/auth/sign-out', { method: 'POST', headers: { cookie, ...origin } });
    expect((await signOut({ origin: 'https://evil.example' })).status).toBe(403);
    expect(await me(cookie)).toMatchObject({ name: 'Dee Roy' });
    expect((await signOut({ 'expo-origin': 'reprepgo://' })).status).toBe(200);
    expect(await me(cookie)).toBe(401);
  });

  it("keeps Better Auth's other endpoints closed: a member can't rename themselves for the board", async () => {
    const cookie = await signIn(ann);
    const post = (path: string, body: object) =>
      call(`/api/auth/${path}`, {
        method: 'POST',
        headers: { cookie, 'expo-origin': 'reprepgo://', 'content-type': 'application/json' },
        body: JSON.stringify(body),
      });
    expect(
      (await post('update-user', { name: 'Admin', image: 'https://evil.example/a.png' })).status,
    ).toBe(404);
    expect((await post('delete-user', {})).status).toBe(404);
    expect(await me(cookie)).toMatchObject({ name: 'Ann Lee' });
  });

  it('takes 30 posts a minute from one IP; another IP still signs in', async () => {
    const post = () =>
      call('/api/auth/sign-in/social', {
        method: 'POST',
        headers: { 'cf-connecting-ip': '192.0.2.1' },
      });
    const passed = await passedBeforeLimit(async () => (await post()).status, 30);
    expect(passed).toBeGreaterThanOrEqual(30);
    expect(passed).toBeLessThanOrEqual(60);
    expect(await me(await signIn(bob))).toMatchObject({ name: 'Bob Day' });
  });

  it('signs a phone in anonymously, 5 a minute from one IP', async () => {
    expect(await me(await anonymously())).toMatchObject({
      name: 'Anonymous',
      image: null,
      isAnonymous: true,
      consents: [],
    });
    expect(await me(await signIn(ann))).toMatchObject({ isAnonymous: false });
    const post = async () => {
      const response = await call('/api/auth/sign-in/anonymous', {
        method: 'POST',
        headers: { 'expo-origin': 'reprepgo://', 'cf-connecting-ip': '192.0.2.2' },
      });
      return response.status;
    };
    const passed = await passedBeforeLimit(post, 5);
    expect(passed).toBeGreaterThanOrEqual(5);
    expect(passed).toBeLessThanOrEqual(10);
  });

  it('counts an IPv6 network as one caller, and an IPv4-mapped address as its IPv4', async () => {
    const post = async (ip: string) => {
      const response = await call('/api/auth/sign-in/anonymous', {
        method: 'POST',
        headers: { 'expo-origin': 'reprepgo://', 'cf-connecting-ip': ip },
      });
      return response.status;
    };
    let host = 0;
    const network = await passedBeforeLimit(() => post(`2001:db8:7:9::${++host}`), 5);
    expect(network).toBeLessThanOrEqual(10);
    expect(await post('2001:db8:7:a::1')).toBe(200);

    const cases = [
      '2001:db8:ab:cd::1',
      '2001:DB8:AB:CD::2',
      '2001:Db8:aB:cD::3',
      '2001:dB8:Ab:Cd::4',
    ];
    let typed = 0;
    const cased = await passedBeforeLimit(() => post(cases[typed++ % 4] ?? ''), 5);
    expect(cased).toBeLessThanOrEqual(10);
    for (const ip of cases) expect(await post(ip)).toBe(429);

    const spellings = [
      '192.0.2.3',
      '::ffff:192.0.2.3',
      '::ffff:c000:203',
      '0:0:0:0:0:ffff:c000:0203',
    ];
    let turn = 0;
    const mapped = await passedBeforeLimit(() => post(spellings[turn++ % 4] ?? ''), 5);
    expect(mapped).toBeLessThanOrEqual(10);
    for (const ip of spellings) expect(await post(ip)).toBe(429);
  });

  it("refuses a change another site's page asks for, though the browser sends the cookie", async () => {
    const { cookie } = await someone();
    const share = (headers: Record<string, string>) =>
      call('/consent', {
        method: 'PUT',
        headers: { cookie, 'content-type': 'application/json', ...headers },
        body: JSON.stringify({ kind: 'traces', policyVersion: '2026-02-01', granted: true }),
      });
    expect((await share({ origin: 'https://evil.example' })).status).toBe(403);
    expect(await me(cookie)).toMatchObject({ consents: [] });
    expect((await share({})).status).toBe(204);
  });

  it('keeps a phone used every day signed in: the session check at launch renews it', async () => {
    const cookie = await signIn(dee);
    const userId = await idOf(cookie);
    const DAY = 24 * 60 * 60 * 1000;
    await env.DB.prepare('update session set expires_at = ? where user_id = ?')
      .bind(Date.now() + 363 * DAY, userId)
      .run();
    const expiry = async () =>
      (
        await env.DB.prepare('select expires_at from session where user_id = ?')
          .bind(userId)
          .first()
      )?.expires_at;
    const before = await expiry();
    const fromMe = await call('/me', { headers: { cookie } });
    expect(fromMe.headers.getSetCookie()).toEqual([]);
    expect(await expiry()).toBe(before);
    const atLaunch = await call('/api/auth/get-session', {
      headers: { cookie, 'expo-origin': 'reprepgo://' },
    });
    expect(atLaunch.headers.getSetCookie().join()).toMatch(/session_token=.*Max-Age=31536000/);
    expect(await expiry()).toBeGreaterThan(Date.now() + 364 * DAY);
  });
});
