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
    expect((await traces('2026-02-01', true)).status).toBe(204);
    expect(await inForce()).toEqual([
      { kind: 'traces', policyVersion: '2026-03-01', grantedAt: expect.any(Number) },
    ]);
    await traces('2026-03-01', false);
    expect(await inForce()).toEqual([]);
    const rows = await env.DB.prepare('select withdrawn_at from consents where user_id = ?')
      .bind(await idOf(cookie))
      .all();
    expect(rows.results.map((r) => r.withdrawn_at)).toEqual([
      expect.any(Number),
      expect.any(Number),
    ]);
    const unknown = { kind: 'faces', policyVersion: '2026-02-01', granted: true };
    expect((await consent(cookie, unknown)).status).toBe(400);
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

  it('an old delivery cannot undo a later answer, but a fresh answer still works', async () => {
    const { cookie } = await someone();
    const installId = crypto.randomUUID();
    const traces = (sequence: number, granted: boolean) =>
      consent(cookie, {
        kind: 'traces',
        policyVersion: '2026-02-01',
        granted,
        delivery: { installId, sequence },
      });

    expect((await traces(1, true)).status).toBe(204);
    expect((await traces(3, false)).status).toBe(204);
    expect((await traces(1, true)).status).toBe(204);
    expect(await me(cookie)).toMatchObject({ consents: [] });
    expect((await traces(2, true)).status).toBe(204);
    expect(await me(cookie)).toMatchObject({ consents: [] });

    expect((await traces(4, true)).status).toBe(204);
    expect((await traces(3, false)).status).toBe(204);
    expect(await me(cookie)).toMatchObject({ consents: [{ kind: 'traces' }] });
  });

  it('refuses a consent body over 4 KB', async () => {
    const { cookie } = await someone();
    const padded = {
      kind: 'video',
      policyVersion: '2026-02-01',
      granted: true,
      note: 'x'.repeat(4096),
    };
    expect((await consent(cookie, padded)).status).toBe(413);
  });

  it('takes 60 consent changes a minute from one account', async () => {
    const { cookie } = await someone();
    const change = async () =>
      (await consent(cookie, { kind: 'video', policyVersion: '2026-02-01', granted: true })).status;
    const passed = await passedBeforeLimit(change, 60);
    expect(passed).toBeGreaterThanOrEqual(60);
    expect(passed).toBeLessThanOrEqual(120);
  });
});
