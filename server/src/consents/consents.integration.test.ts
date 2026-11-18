import { describe, expect, it } from 'vite-plus/test';

import {
  bob,
  consent,
  dee,
  env,
  idOf,
  me,
  passedBeforeLimit,
  signIn,
  someone,
} from '../__fixtures__/worker';

describe('consents', () => {
  it('keeps one consent in force per kind: given, given again, replaced by a new policy, withdrawn', async () => {
    const cookie = await signIn(bob);
    const inForce = async () => {
      const you = await me(cookie);
      return typeof you === 'number' ? you : you.consents;
    };
    const traces = (policyVersion: string, granted: boolean) =>
      consent(cookie, { kind: 'traces', policyVersion, granted });

    expect((await traces('2026-02-01', true)).status).toBe(204);
    await traces('2026-02-01', true);
    expect(await inForce()).toEqual([
      { kind: 'traces', policyVersion: '2026-02-01', grantedAt: expect.any(Number) },
    ]);
    await traces('2026-03-01', true);
    expect(await inForce()).toEqual([
      { kind: 'traces', policyVersion: '2026-03-01', grantedAt: expect.any(Number) },
    ]);
    // An old app's grant arriving late doesn't take you back to the older policy.
    expect((await traces('2026-02-01', true)).status).toBe(204);
    expect(await inForce()).toEqual([
      { kind: 'traces', policyVersion: '2026-03-01', grantedAt: expect.any(Number) },
    ]);
    await traces('2026-03-01', false);
    expect(await inForce()).toEqual([]);
    // The proof stays: both grants, the first stamped when replaced, the second when withdrawn.
    const rows = await env.DB.prepare('select withdrawn_at from consents where user_id = ?')
      .bind(await idOf(cookie))
      .all();
    expect(rows.results.map((r) => r.withdrawn_at)).toEqual([
      expect.any(Number),
      expect.any(Number),
    ]);
    const unknown = { kind: 'faces', policyVersion: '2026-02-01', granted: true };
    expect((await consent(cookie, unknown)).status).toBe(400);
    // Not a date: it would sort past every real version and stay in force.
    const undated = { kind: 'traces', policyVersion: 'v1', granted: true };
    expect((await consent(cookie, undated)).status).toBe(400);
  });

  it('takes a double tap of Agree as one grant', async () => {
    const cookie = await signIn(dee);
    const agree = () =>
      consent(cookie, { kind: 'traces', policyVersion: '2026-02-01', granted: true });
    const answers = await Promise.all([agree(), agree()]);
    expect(answers.map((r) => r.status)).toEqual([204, 204]);
    const rows = await env.DB.prepare('select id from consents where user_id = ?')
      .bind(await idOf(cookie))
      .all();
    expect(rows.results).toHaveLength(1);
  });

  it('takes 60 consent changes a minute from one account', async () => {
    const { cookie } = await someone();
    const change = async () =>
      (await consent(cookie, { kind: 'video', policyVersion: '2026-02-01', granted: true })).status;
    const passed = await passedBeforeLimit(change, 60);
    expect(passed).toBeGreaterThanOrEqual(60);
    expect(passed).toBeLessThanOrEqual(120);
    // Up to 120 real requests: well past the default 5 s on a slow run.
  }, 20_000);
});
