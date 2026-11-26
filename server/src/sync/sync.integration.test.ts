import { describe, expect, it } from 'vite-plus/test';

import {
  create,
  done,
  edit,
  felt,
  freeze,
  join,
  leave,
  push,
  set,
  version,
} from '../__fixtures__/outbox';
import { addDays } from '@/lib/day';
import { call, env, passedBeforeLimit, revenuecat, someone } from '../__fixtures__/worker';

type Page = {
  rows: { entity: string; row: Record<string, unknown> }[];
  cursor: number;
  more: boolean;
};
async function pull(cookie: string, after: number | string = 0) {
  const response = await call(`/sync?after=${after}`, { headers: { cookie } });
  return response.ok ? response.json<Page>() : response.status;
}
const page = async (cookie: string, after?: number) => {
  const answer = await pull(cookie, after);
  if (typeof answer === 'number') throw new Error(`pull answered ${answer}`);
  return answer;
};
const MB = 1024 * 1024;
const attemptsOf = (n: number) =>
  Array.from({ length: n }, (_, i) => ({
    startMs: i * 2000,
    bottomMs: i * 2000 + 900,
    endMs: i * 2000 + 1800,
    counted: i % 7 !== 0,
    depth: 0.8 + (i % 20) / 97,
    cue: i % 7 === 0 ? 'go lower' : null,
  }));
const rows = async (table: string, userId: string) =>
  (await env.DB.prepare(`select * from ${table} where user_id = ?`).bind(userId).all()).results;

describe('sync: the phone sends its outbox', () => {
  it('rejects unrepresentable creation and archive timestamps', async () => {
    const { cookie } = await someone();
    const authored = create('invalid-date', 'invalid-date-v1');
    for (const timestamp of [9000000000000000, Number.MAX_SAFE_INTEGER]) {
      const response = await call('/sync', {
        method: 'POST',
        headers: { cookie, 'content-type': 'application/json' },
        body: JSON.stringify({
          changes: [
            {
              ...authored,
              payload: {
                ...authored.payload,
                version: { ...authored.payload.version, createdAt: timestamp },
              },
            },
            {
              entity: 'challenge',
              entityId: 'invalid-date',
              op: 'archive',
              payload: { retiredAt: timestamp },
            },
          ],
        }),
      });
      expect(await response.json()).toMatchObject({ results: [{ ok: false }, { ok: false }] });
    }
  });

  it('round-trips a scheduled plan and its pinned run without flattening the recovery calendar', async () => {
    const { cookie } = await someone();
    const authored = create('scheduled', 'scheduled-v1');
    const plan = {
      type: 'scheduled',
      session: authored.payload.version.plan,
      schedule: ['training', 'rest', 'training'],
    };
    const joined = join('scheduled-run', 'scheduled');
    expect(
      await push(cookie, [
        {
          ...authored,
          payload: { ...authored.payload, version: { ...authored.payload.version, days: 3, plan } },
        },
        { ...joined, payload: { ...joined.payload, pinnedVersionId: 'scheduled-v1' } },
      ]),
    ).toEqual({ results: [{ ok: true }, { ok: true }] });
    const restored = await page(cookie);
    expect(restored.rows.find((row) => row.entity === 'challenge_version')?.row).toMatchObject({
      days: 3,
      plan,
    });
    expect(restored.rows.find((row) => row.entity === 'run')?.row.pinnedVersionId).toBe(
      'scheduled-v1',
    );
  });
  it('archives only your challenge, syncs that archive, and keeps it through retries and offline edits', async () => {
    const { cookie: phone, id: you } = await someone();
    const archive = {
      entity: 'challenge',
      entityId: 'archived',
      op: 'archive',
      payload: { retiredAt: 1234, v: 1 },
    };
    await push(phone, [create('archived', 'a-v1'), join('a-run', 'archived')]);
    const first = await page(phone);
    await push((await someone()).cookie, [archive]);
    expect(await rows('challenges', you)).toMatchObject([{ retired_at: null }]);

    expect(await push(phone, [archive])).toEqual({ results: [{ ok: true }] });
    expect((await page(phone, first.cursor)).rows).toMatchObject([
      { entity: 'challenge', row: { id: 'archived', retiredAt: 1234 } },
    ]);
    await push(phone, [
      { ...archive, payload: { retiredAt: 5678 } },
      create('archived', 'a-v1'),
      edit('archived', 'a-v2', 2),
      done('a-workout', 'a-run', ['a-set']),
    ]);
    expect(await rows('challenges', you)).toMatchObject([
      { retired_at: 1234, current_version_id: 'a-v1' },
    ]);
    const restored = await page(phone);
    expect(restored.rows).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          entity: 'challenge',
          row: expect.objectContaining({ retiredAt: 1234 }),
        }),
        expect.objectContaining({ entity: 'run', row: expect.objectContaining({ id: 'a-run' }) }),
        expect.objectContaining({
          entity: 'workout',
          row: expect.objectContaining({ id: 'a-workout' }),
        }),
      ]),
    );
    expect(await rows('sets', you)).toHaveLength(1);
  });

  it('keeps each change once, however often the phone sends it', async () => {
    const { cookie: phone, id: you } = await someone();
    const outbox = [
      create('c1', 'c1-v1'),
      join('r1', 'c1'),
      done('w1', 'r1', ['s1', 's2']),
      freeze('2026-11-09'),
    ];
    const allTaken = { results: outbox.map(() => ({ ok: true })) };
    expect(await push(phone, outbox)).toEqual(allTaken);
    expect(await push(phone, outbox)).toEqual(allTaken);

    expect(await rows('workouts', you)).toHaveLength(1);
    expect(await rows('sets', you)).toEqual([
      expect.objectContaining({ id: 's1', plan_step: 0, reps: 10, workout_id: 'w1' }),
      expect.objectContaining({ id: 's2', plan_step: 2 }),
    ]);
    expect(await push(phone, [done('w1', 'r1', ['s9'])])).toEqual({ results: [{ ok: true }] });
    expect(await rows('sets', you)).toHaveLength(2);
    expect(await rows('challenge_versions', you)).toHaveLength(1);
    expect(await rows('streak_events', you)).toHaveLength(1);
    const log = await rows('changes', you);
    expect(log).toHaveLength(5);
    expect(new Set(log.map((c) => c.entity))).toEqual(
      new Set(['challenge', 'challenge_version', 'run', 'streak_event', 'workout']),
    );
  });

  it("edits and leaving change only the account's own rows; the last edit taken wins", async () => {
    const { cookie: annPhone, id: annId } = await someone('Ann');
    const ofC2 = async (table: string) =>
      (await rows(table, annId)).filter(
        (r) => r.id === 'r2' || r.id === 'c2' || r.challenge_id === 'c2',
      );
    await push(annPhone, [create('c2', 'c2-v1'), join('r2', 'c2'), edit('c2', 'c2-v2', 2)]);
    await push(annPhone, [edit('c2', 'c2-v3', 2)]);

    await push(annPhone, [create('c9', 'c9-v1'), edit('c2', 'c9-v1', 4)]);
    expect(await ofC2('challenges')).toEqual([
      expect.objectContaining({ current_version_id: 'c2-v3' }),
    ]);

    const { cookie: bobPhone } = await someone('Bob');
    expect(await push(bobPhone, [edit('c2', 'bob-v', 9), leave('r2')])).toEqual({
      results: [{ ok: true }, { ok: true }],
    });

    expect(await ofC2('challenges')).toEqual([
      expect.objectContaining({ current_version_id: 'c2-v3' }),
    ]);
    expect(new Set((await ofC2('challenge_versions')).map((v) => v.id))).toEqual(
      new Set(['c2-v1', 'c2-v2', 'c2-v3']),
    );
    expect(await ofC2('runs')).toEqual([expect.objectContaining({ ended_on: null })]);

    await push(annPhone, [edit('c2', 'c2-v2', 2)]);
    expect(await ofC2('challenges')).toEqual([
      expect.objectContaining({ current_version_id: 'c2-v3' }),
    ]);

    await push(annPhone, [leave('r2')]);
    await push(annPhone, [
      { ...leave('r2'), payload: { endedOn: '2026-11-12', endReason: 'left' } },
    ]);
    expect(await ofC2('runs')).toEqual([
      expect.objectContaining({ ended_on: '2026-11-11', end_reason: 'left' }),
    ]);
  });

  it('refuses a history too long to judge', async () => {
    const { cookie: phone } = await someone();
    const big = (rounds: number) => ({
      ...create('c-big', 'c-big-v1'),
      payload: {
        ...create('c-big', 'c-big-v1').payload,
        version: {
          ...version('c-big', 'c-big-v1', 1),
          plan: [{ steps: [{ exercise: 'squat', goal: { type: 'reps', n: 10 } }], rounds }],
        },
      },
    });
    const long = {
      ...create('c-long', 'c-long-v1'),
      payload: {
        ...create('c-long', 'c-long-v1').payload,
        version: { ...version('c-long', 'c-long-v1', 1), days: 366 },
      },
    };
    const ancient = { ...join('r-old', 'c-big'), payload: { ...join('r-old', 'c-big').payload } };
    ancient.payload.startedOn = '0100-01-01';
    const answer = await push(phone, [big(201), long, ancient, big(200)]);
    expect(answer).toMatchObject({
      results: [
        { ok: false, reason: expect.stringContaining('200 sets') },
        { ok: false, reason: expect.stringContaining('days') },
        { ok: false, reason: expect.stringContaining('2026-01-01') },
        { ok: true },
      ],
    });
  });

  it('refuses a set bigger than any phone writes, and keeps one at the limits', async () => {
    const { cookie: phone, id: you } = await someone();
    const pad = (kb: number) => 'x'.repeat(kb * 1024);
    const workout = (id: string, fields: object) => {
      const sent = done(id, null, []);
      return {
        ...sent,
        payload: {
          workout: { ...sent.payload.workout, sets: [{ ...set(id, `${id}-s`, 0), ...fields }] },
        },
      };
    };
    const answer = await push(phone, [
      workout('w-goal', { goal: { type: 'reps', n: 10, note: pad(1) } }),
      workout('w-metrics', { metrics: { note: pad(17) } }),
      workout('w-reps', { reps: 10_001 }),
      workout('w-noreps', { noReps: 10_001 }),
      workout('w-held', { heldMs: 86_400_001 }),
      workout('w-step', { planStep: 400 }),
      workout('w-edge', {
        reps: 10_000,
        noReps: 10_000,
        heldMs: 86_400_000,
        planStep: 399,
        attempts: attemptsOf(3_000),
      }),
    ]);
    expect(answer).toMatchObject({
      results: [...Array.from({ length: 6 }, () => ({ ok: false })), { ok: true }],
    });
    expect((await rows('sets', you)).map((s) => s.id)).toEqual(['w-edge-s']);
  });

  it('takes an 8-week backlog of full workouts within one day', async () => {
    const { cookie: phone, id: you } = await someone();
    const backlog = Array.from({ length: 250 }, (_, i) => {
      const setIds = Array.from({ length: 8 }, (_, s) => `backlog-${i}-${s}`);
      const sent = done(`backlog-${i}`, null, setIds);
      const sets = sent.payload.workout.sets.map((s) => ({ ...s, attempts: attemptsOf(15) }));
      return { ...sent, payload: { ...sent.payload, workout: { ...sent.payload.workout, sets } } };
    });
    for (let i = 0; i < backlog.length; i += 10) {
      expect(await push(phone, backlog.slice(i, i + 10))).toEqual({
        results: Array.from({ length: 10 }, () => ({ ok: true })),
      });
    }
    expect(await rows('workouts', you)).toHaveLength(250);
    const [usage] = await rows('sync_usage', you);
    expect(usage?.bytes).toBeGreaterThan(3 * MB);
  }, 30_000);

  it('refuses whole sends once an account has sent 10 MB today, and takes them the next UTC day', async () => {
    const { cookie: phone, id: you } = await someone();
    const today = new Date().toISOString().slice(0, 10);
    await env.DB.prepare('insert into sync_usage (user_id, day, bytes) values (?, ?, ?)')
      .bind(you, today, 10 * MB - 1)
      .run();
    expect(await push(phone, [freeze('2026-11-01')])).toEqual({ results: [{ ok: true }] });
    expect(await push(phone, [freeze('2026-11-02')])).toBe(429);
    expect((await rows('streak_events', you)).map((e) => e.day)).toEqual(['2026-11-01']);

    await env.DB.prepare('update sync_usage set day = ? where user_id = ?')
      .bind(addDays(today, -1), you)
      .run();
    expect(await push(phone, [freeze('2026-11-02')])).toEqual({ results: [{ ok: true }] });
    const [usage] = await rows('sync_usage', you);
    expect(usage).toMatchObject({ day: today, bytes: expect.toSatisfy((b: number) => b < 1024) });
  });

  it("refuses a change it can't read and keeps the others", async () => {
    const { cookie: phone, id: you } = await someone();
    const broken = done('w-bad', null, ['s-bad']);
    const answer = await push(phone, [
      { ...broken, payload: { workout: { ...broken.payload.workout, day: '2026-02-30' } } },
      {
        ...create('c-null', 'c-null-v1'),
        payload: {
          ...create('c-null', 'c-null-v1').payload,
          version: { ...version('c-null', 'c-null-v1', 1), plan: null },
        },
      },
      done('w-odd', null, []),
      { ...done('w-odd', null, []), entityId: 'w-other' },
      freeze('2026-11-08'),
      { entity: 'workout', entityId: 'w', op: 'teleport', payload: {} },
    ]);
    expect(answer).toMatchObject({
      results: [
        { ok: false, reason: expect.stringContaining('day') },
        { ok: false, reason: expect.stringContaining('null') },
        { ok: true },
        { ok: false, reason: expect.stringContaining('entityId') },
        { ok: true },
        { ok: false },
      ],
    });
    expect((await rows('workouts', you)).map((w) => w.id)).not.toContain('w-bad');
    expect((await rows('streak_events', you)).map((e) => e.id)).toContain('used:2026-11-08');

    expect(
      await push(
        phone,
        Array.from({ length: 51 }, () => freeze('2026-11-07')),
      ),
    ).toBe(400);
    const garbled = await call('/sync', {
      method: 'POST',
      headers: { cookie: phone, 'content-type': 'application/json' },
      body: '{"changes": [',
    });
    expect(garbled.status).toBe(400);
  });

  it('takes 60 sends a minute from one account; another account still syncs', async () => {
    const { cookie: phone } = await someone();
    const send = async () => ((await push(phone, [])) === 429 ? 429 : 200);
    const passed = await passedBeforeLimit(send, 60);
    expect(passed).toBeGreaterThanOrEqual(60);
    expect(passed).toBeLessThanOrEqual(120);
    expect(await push((await someone()).cookie, [])).toEqual({ results: [] });
  });

  it('only Pro pulls: a free account still sends, and RevenueCat is asked once a period', async () => {
    const { cookie: phone, id: you } = await someone();
    revenuecat.customers.set(you, 'none');
    expect(await push(phone, [freeze('2026-11-03')])).toEqual({ results: [{ ok: true }] });
    expect(await pull(phone)).toBe(402);

    revenuecat.customers.set(you, Date.now() + 60 * 60_000);
    revenuecat.asked.length = 0;
    expect((await page(phone)).rows.map((r) => r.entity)).toEqual(['streak_event']);
    await page(phone);
    expect(revenuecat.asked).toEqual([you]);

    await env.DB.prepare('update pro_until set until = ? where user_id = ?')
      .bind(Date.now() - 1, you)
      .run();
    revenuecat.customers.set(you, Date.now() - 1);
    expect(await pull(phone)).toBe(402);
    expect(revenuecat.asked).toEqual([you, you]);
    expect(await rows('pro_until', you)).toEqual([]);

    revenuecat.customers.set(you, 'down');
    expect((await page(phone)).rows.map((r) => r.entity)).toEqual(['streak_event']);

    const day = 24 * 60 * 60_000;
    revenuecat.customers.set(you, Date.now() + 365 * day);
    await page(phone);
    expect(await rows('pro_until', you)).toEqual([
      { user_id: you, until: expect.toSatisfy((until: number) => until <= Date.now() + day) },
    ]);
  });

  it('another phone of the account pulls its rows in pages, as the phone keeps them', async () => {
    const { cookie: phone, id: you } = await someone();
    await push(phone, [
      create('c4', 'c4-v1'),
      join('r4', 'c4'),
      done('w4', 'r4', ['s4', 's5']),
      freeze('2026-11-03'),
    ]);

    const first = await page(phone);
    expect(first.more).toBe(false);
    expect(first.rows.map((r) => r.entity)).toEqual([
      'challenge_version',
      'challenge',
      'run',
      'workout',
      'streak_event',
    ]);
    const [, challenge, , workout] = first.rows;
    expect(challenge?.row).toEqual({
      id: 'c4',
      owner: you,
      visibility: 'private',
      currentVersionId: 'c4-v1',
      retiredAt: null,
      origin: null,
    });
    expect(workout?.row).toMatchObject({
      id: 'w4',
      runId: 'r4',
      status: 'done',
      day: '2026-11-11',
    });
    expect(workout?.row.sets).toEqual([
      expect.objectContaining({ id: 's4', planStep: 0, attempts: set('w4', 's4', 0).attempts }),
      expect.objectContaining({ id: 's5', planStep: 2 }),
    ]);
    for (const serverOnly of ['userId', 'proofUntil']) {
      expect(Object.keys(workout?.row ?? {})).not.toContain(serverOnly);
    }

    await push(phone, [edit('c4', 'c4-v2', 2), leave('r4')]);
    const next = await page(phone, first.cursor);
    expect(next.rows.map((r) => [r.entity, r.row.id])).toEqual([
      ['challenge_version', 'c4-v2'],
      ['challenge', 'c4'],
      ['run', 'r4'],
    ]);
    expect(next.rows[1]?.row.currentVersionId).toBe('c4-v2');
    expect(next.rows[2]?.row.endedOn).toBe('2026-11-11');
    expect((await page(phone, next.cursor)).rows).toEqual([]);

    const days = Array.from({ length: 60 }, (_, i) =>
      freeze(`2026-0${1 + Math.floor(i / 28)}-${String(1 + (i % 28)).padStart(2, '0')}`),
    );
    await push(phone, days.slice(0, 50));
    await push(phone, days.slice(50));
    const one = await page(phone, next.cursor);
    const two = await page(phone, one.cursor);
    expect([one.rows.length, one.more, two.rows.length, two.more]).toEqual([50, true, 10, false]);

    const others = await page((await someone()).cookie);
    expect(others.rows.map((r) => r.row.id)).not.toContain('c4');
    expect(await pull(phone, 'yesterday')).toBe(400);
  });

  it('keeps which challenges the coach made through edits and archiving, from old and new apps', async () => {
    const { cookie: phone } = await someone();
    const sent = [
      create('old', 'old-v1'),
      create('mine', 'mine-v1', null),
      create('coach', 'coach-v1', 'coach'),
      edit('coach', 'coach-v2', 2),
      {
        entity: 'challenge',
        entityId: 'coach',
        op: 'archive',
        payload: { retiredAt: Date.parse('2026-11-12T08:00:00Z') },
      },
    ];
    expect(await push(phone, sent)).toEqual({ results: sent.map(() => ({ ok: true })) });
    expect(await push(phone, [create('odd', 'odd-v1', 'robot')])).toMatchObject({
      results: [{ ok: false }],
    });

    const pulled = (await page(phone)).rows.flatMap(({ entity, row }) =>
      entity === 'challenge' ? [[row.id, row.origin, row.currentVersionId]] : [],
    );
    expect(pulled).toEqual([
      ['old', null, 'old-v1'],
      ['mine', null, 'mine-v1'],
      ['coach', 'coach', 'coach-v2'],
    ]);
  });

  it('keeps how a workout felt and why a run was left, for the account itself, from old and new apps', async () => {
    const { cookie: phone, id: you } = await someone();
    const oldApp = [create('c5', 'c5-v1'), join('r5', 'c5'), done('w5', 'r5', []), leave('r5')];
    expect(await push(phone, oldApp)).toEqual({ results: oldApp.map(() => ({ ok: true })) });
    const { cursor } = await page(phone);

    const newJoin = {
      ...join('r6', 'c5'),
      payload: { ...join('r6', 'c5').payload, leaveReason: null },
    };
    const newApp = [
      newJoin,
      done('w6', 'r6', [], { effort: 'hard' }),
      done('w7', 'r6', [], { effort: null }),
      felt('w7', 'easy'),
      leave('r6', 'too_hard'),
    ];
    expect(await push(phone, newApp)).toEqual({ results: newApp.map(() => ({ ok: true })) });
    expect(await push(phone, [felt('w8', 'sometimes'), leave('r6', 'lazy')])).toMatchObject({
      results: [{ ok: false }, { ok: false }],
    });

    const workouts = await env.DB.prepare(
      'select id, effort from workouts where user_id = ? order by id',
    )
      .bind(you)
      .all();
    expect(workouts.results).toEqual([
      { id: 'w5', effort: null },
      { id: 'w6', effort: 'hard' },
      { id: 'w7', effort: 'easy' },
    ]);
    const runs = await env.DB.prepare(
      'select id, leave_reason from runs where user_id = ? order by id',
    )
      .bind(you)
      .all();
    expect(runs.results).toEqual([
      { id: 'r5', leave_reason: null },
      { id: 'r6', leave_reason: 'too_hard' },
    ]);

    const pulledAfter = async (after: number) =>
      (await page(phone, after)).rows.map(({ entity, row }) => [
        entity,
        row.id,
        row.effort ?? row.leaveReason,
      ]);
    expect(await pulledAfter(cursor)).toEqual([
      ['workout', 'w6', 'hard'],
      ['workout', 'w7', 'easy'],
      ['run', 'r6', 'too_hard'],
    ]);
    const { cursor: later } = await page(phone, cursor);
    await push(phone, [felt('w5', 'okay')]);
    expect(await pulledAfter(later)).toEqual([['workout', 'w5', 'okay']]);
  });

  it('keeps an effort when the phone sends its workouts again, and lets no one else set it', async () => {
    const { cookie: phone, id: you } = await someone();
    await push(phone, [done('w9', null, ['s9'])]);
    await push(phone, [done('w9', null, ['s9'], { effort: 'okay' })]);
    await push(phone, [done('w9', null, ['s9'], { effort: null })]);
    await push(phone, [done('w9', null, ['s9'])]);
    await push((await someone()).cookie, [felt('w9', 'hard')]);
    const effort = await env.DB.prepare('select effort from workouts where user_id = ?')
      .bind(you)
      .first();
    expect(effort).toEqual({ effort: 'okay' });
  });
});
