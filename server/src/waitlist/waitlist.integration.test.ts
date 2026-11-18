import { describe, expect, it } from 'vite-plus/test';

import { call, env, passedBeforeLimit } from '../__fixtures__/worker';

let ips = 0;
/** The home page's form, posted from the page itself, each test from its own IP so none meets the limit. */
const post = (
  fields: Record<string, string>,
  origin: string = env.BETTER_AUTH_URL,
  ip = `10.2.0.${++ips}`,
) =>
  call('/waitlist', {
    method: 'POST',
    headers: { origin, 'cf-connecting-ip': ip },
    body: new URLSearchParams(fields),
  });

const rowsFor = async (email: string) =>
  (
    await env.DB.prepare('select email, platform from waitlist where email = ? order by platform')
      .bind(email)
      .all()
  ).results;

describe('waitlist', () => {
  it('keeps the email lower-cased and trimmed, then sends you to the thanks, once per platform', async () => {
    const joined = await post({ email: '  Ann@Example.COM ', platform: 'android' });
    expect(joined.status).toBe(303);
    expect(joined.headers.get('location')).toBe('/?joined=android#waitlist');
    expect(await rowsFor('ann@example.com')).toEqual([
      { email: 'ann@example.com', platform: 'android' },
    ]);

    // Again, as a resubmit would: still one row.
    expect((await post({ email: 'ann@example.com', platform: 'android' })).status).toBe(303);
    // Both phones: one row each.
    expect((await post({ email: 'ann@example.com', platform: 'ios' })).status).toBe(303);
    expect(await rowsFor('ann@example.com')).toEqual([
      { email: 'ann@example.com', platform: 'android' },
      { email: 'ann@example.com', platform: 'ios' },
    ]);
  });

  it('shows the form again with the problem and what you typed, keeping nothing', async () => {
    const badEmail = await post({ email: 'bob-at-example.com', platform: 'ios' });
    expect(badEmail.status).toBe(400);
    expect(badEmail.headers.get('content-security-policy')).toContain("form-action 'self'");
    const page = await badEmail.text();
    expect(page).toContain('email address doesn’t look right');
    expect(page).toContain('value="bob-at-example.com"');
    expect(page).toMatch(/value="ios"[^>]*checked/);
    // The answer opens at the top of the page: the field takes focus and carries the problem.
    expect(page).toMatch(/<input[^>]*name="email"[^>]*autofocus[^>]*aria-invalid="true"/);
    expect(page).toMatch(/aria-describedby="waitlist-problem"/);

    const noPlatform = await post({ email: 'bob@example.com' });
    expect(noPlatform.status).toBe(400);
    const again = await noPlatform.text();
    expect(again).toContain('Pick Android or iPhone');
    expect(again).toContain('value="bob@example.com"');

    const tooLong = await post({ email: `${'b'.repeat(250)}@example.com`, platform: 'ios' });
    expect(tooLong.status).toBe(400);
    // Not read, and not echoed back: a form is far under 4 KB.
    const huge = await post({ email: `${'b'.repeat(5000)}@example.com`, platform: 'ios' });
    expect(huge.status).toBe(413);

    const { results } = await env.DB.prepare(
      "select * from waitlist where email like 'bob%' or email like 'bbbb%'",
    ).all();
    expect(results).toEqual([]);
  });

  it("refuses another site's form, and a form with no Origin", async () => {
    const fields = { email: 'carl@example.com', platform: 'android' };
    expect((await post(fields, 'https://evil.example')).status).toBe(403);
    const noOrigin = await call('/waitlist', { method: 'POST', body: new URLSearchParams(fields) });
    expect(noOrigin.status).toBe(403);
    expect(await rowsFor('carl@example.com')).toEqual([]);
  });

  it('takes 30 forms a minute from one IP', async () => {
    const send = async () =>
      (await post({ email: 'dee@example.com', platform: 'ios' }, undefined, '192.0.2.9')).status;
    const passed = await passedBeforeLimit(send, 30);
    expect(passed).toBeGreaterThanOrEqual(30);
    expect(passed).toBeLessThanOrEqual(60);
  });

  it('thanks you for the platform you joined; any other `joined` is the plain form', async () => {
    const ios = await (await call('/?joined=ios')).text();
    expect(ios).toContain('on the App Store');
    expect(ios).not.toContain('<form');
    const other = await (await call('/?joined=windows')).text();
    expect(other).toContain('action="/waitlist"');
    expect(other).not.toContain('on the list');
    expect(other).not.toContain('autofocus');
    // Android is picked until you pick iPhone.
    expect(other).toMatch(/value="android"[^>]*checked/);
    expect(other).not.toMatch(/value="ios"[^>]*checked/);
  });
});
