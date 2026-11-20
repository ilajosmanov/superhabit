import * as Sentry from '@sentry/cloudflare';
import { describe, expect, it, vi } from 'vite-plus/test';

import { addDays } from '@/lib/day';

import { open } from '../db/db';
import { dropTraces } from './store';
import { done, push } from '../__fixtures__/outbox';
import { trace } from '../__fixtures__/trace';
import {
  anonymously,
  call,
  consent,
  env,
  midnightCron,
  passedBeforeLimit,
  someone,
} from '../__fixtures__/worker';

const upload = (cookie: string, setId: string, file: Uint8Array, bindings = env) =>
  call(`/traces/${setId}`, { method: 'PUT', headers: { cookie }, body: file }, bindings);
const share = (cookie: string, granted: boolean) =>
  consent(cookie, { kind: 'traces', policyVersion: '2026-02-01', granted });
const stored = async (...setIds: string[]) =>
  (await env.TRACES.list({ prefix: 'traces/' })).objects
    .map((o) => o.key)
    .filter((key) => setIds.some((id) => key === `traces/${id}.sht`));
const rows = async (userId: string) =>
  (await env.DB.prepare('select set_id from traces where user_id = ?').bind(userId).all()).results;
const cron = () => midnightCron();
const MB = 1024 ** 2;
const GB = 1024 ** 3;
const DAY = 86_400_000;
const pretendShared = (userId: string, setId: string, bytes: number, uploadedAt = Date.now()) =>
  env.DB.prepare(
    "insert into traces (user_id, set_id, write_id, bytes, uploaded_at) values (?, ?, 'pretend', ?, ?)",
  )
    .bind(userId, setId, bytes, uploadedAt)
    .run();
const holding = (sizeAfter: number): D1Database =>
  Object.assign(Object.create(env.DB), {
    prepare: (query: string) => {
      const statement = env.DB.prepare(query);
      return Object.assign(Object.create(statement), {
        run: async () => {
          const result = await statement.run();
          return { ...result, meta: { ...result.meta, size_after: sizeAfter } };
        },
      });
    },
  });

vi.mock('@sentry/cloudflare', async (original) => ({
  ...(await original<typeof Sentry>()),
  captureMessage: vi.fn(),
}));

describe('traces: the phone shares a set', () => {
  it('keeps a shared set once, and refuses what sharing never covered', async () => {
    const { cookie: phone, id: you } = await someone();
    await push(phone, [done('w1', null, ['s1', 's2'])]);

    expect((await upload(phone, 's1', trace('s1'))).status).toBe(403);
    await share(phone, true);
    expect((await upload(phone, 's1', trace('s1'))).status).toBe(204);
    expect((await upload(phone, 's1', trace('s1'))).status).toBe(204);
    expect(await stored('s1', 's2')).toEqual(['traces/s1.sht']);
    expect(await rows(you)).toEqual([{ set_id: 's1' }]);

    expect((await upload(phone, 's2', trace('s2', []))).status).toBe(422);
    expect((await upload(phone, 's2', trace('s1'))).status).toBe(422);
    const damaged = trace('s2');
    damaged[damaged.length - 6] ^= 0xff;
    expect((await upload(phone, 's2', damaged)).status).toBe(422);
    expect((await upload(phone, 's3', trace('s3'))).status).toBe(409);

    const { cookie: bobs } = await someone();
    await share(bobs, true);
    expect((await upload(bobs, 's2', trace('s2'))).status).toBe(409);
    expect(await stored('s1', 's2')).toEqual(['traces/s1.sht']);
  });

  it('takes a file recorded before the question only once sharing is on, and never one after a no', async () => {
    const { cookie: phone } = await someone();
    await push(phone, [done('w8', null, ['s11', 's12'])]);
    expect((await upload(phone, 's11', trace('s11', [], false))).status).toBe(403);
    await share(phone, true);
    expect((await upload(phone, 's11', trace('s11', [], false))).status).toBe(204);
    expect((await upload(phone, 's12', trace('s12', []))).status).toBe(422);
    expect(await stored('s11', 's12')).toEqual(['traces/s11.sht']);
  });

  it('takes a trace from someone who shared without signing in', async () => {
    const phone = await anonymously();
    await share(phone, true);
    await push(phone, [done('w9', null, ['s13'])]);
    expect((await upload(phone, 's13', trace('s13'))).status).toBe(204);
    expect(await stored('s13')).toEqual(['traces/s13.sht']);
  });

  it('keeps nothing when sharing stops while a file goes up, even if it is given again', async () => {
    const { cookie: phone, id: you } = await someone();
    await share(phone, true);
    await push(phone, [done('w4', null, ['s7'])]);
    for (const again of [false, true]) {
      let land = () => {};
      let started = () => {};
      const putting = new Promise<void>((resolve) => (started = resolve));
      const slow = {
        ...env,
        TRACES: {
          ...env.TRACES,
          delete: env.TRACES.delete.bind(env.TRACES),
          put: async (...args: Parameters<R2Bucket['put']>) => {
            started();
            await new Promise<void>((resolve) => (land = resolve));
            return env.TRACES.put(...args);
          },
        },
      };
      const going = upload(phone, 's7', trace('s7'), slow);
      await putting;
      await share(phone, false);
      if (again) await share(phone, true);
      land();
      expect((await going).status).toBe(403);
      expect(await stored('s7')).toEqual([]);
      expect(await rows(you)).toEqual([]);
      if (!again) await share(phone, true);
    }
  });

  it('a file that lands after a deletion read its row still has a row to find it by', async () => {
    const { cookie: phone, id: you } = await someone();
    await share(phone, true);
    await push(phone, [done('w7', null, ['s10'])]);
    let land = () => {};
    let started = () => {};
    const putting = new Promise<void>((resolve) => (started = resolve));
    const slow = {
      ...env,
      TRACES: {
        ...env.TRACES,
        delete: env.TRACES.delete.bind(env.TRACES),
        put: async (...args: Parameters<R2Bucket['put']>) => {
          started();
          await new Promise<void>((resolve) => (land = resolve));
          return env.TRACES.put(...args);
        },
      },
    };
    const going = upload(phone, 's10', trace('s10'), slow);
    await putting;
    let deleted = () => {};
    const keyGone = new Promise<void>((resolve) => (deleted = resolve));
    let uploaded = () => {};
    const finished = new Promise<void>((resolve) => (uploaded = resolve));
    const dropping = dropTraces(
      open(env),
      {
        ...env.TRACES,
        delete: async (keys: string | string[]) => {
          await env.TRACES.delete(keys);
          deleted();
          await finished;
        },
      },
      you,
    );
    await keyGone;
    land();
    expect((await going).status).toBe(204);
    uploaded();
    await dropping;
    expect(await stored('s10')).toEqual(['traces/s10.sht']);
    expect(await rows(you)).toEqual([{ set_id: 's10' }]);
    await share(phone, false);
    expect(await stored('s10')).toEqual([]);
  });

  it('a file that lands after its account was deleted goes with it', async () => {
    const { cookie: phone, id: you } = await someone();
    await share(phone, true);
    await push(phone, [done('w6', null, ['s9'])]);
    let land = () => {};
    let started = () => {};
    const putting = new Promise<void>((resolve) => (started = resolve));
    const slow = {
      ...env,
      TRACES: {
        ...env.TRACES,
        delete: env.TRACES.delete.bind(env.TRACES),
        put: async (...args: Parameters<R2Bucket['put']>) => {
          started();
          await new Promise<void>((resolve) => (land = resolve));
          return env.TRACES.put(...args);
        },
      },
    };
    const going = upload(phone, 's9', trace('s9'), slow);
    await putting;
    await call('/account', { method: 'DELETE', headers: { cookie: phone } });
    land();
    expect((await going).status).toBe(403);
    await cron();
    expect(await stored('s9')).toEqual([]);
    expect(await rows(you)).toEqual([]);
  });

  it('finishes a deletion that failed: the daily sweep, or before sharing is given again', async () => {
    const { cookie: phone, id: you } = await someone();
    await share(phone, true);
    await push(phone, [done('w5', null, ['s8'])]);
    await upload(phone, 's8', trace('s8'));
    const failing = {
      ...env,
      TRACES: {
        ...env.TRACES,
        delete: async () => {
          throw new Error('R2 is down');
        },
      },
    };
    const withdraw = { kind: 'traces', policyVersion: '2026-02-01', granted: false };
    const body = { method: 'PUT', headers: { cookie: phone, 'content-type': 'application/json' } };
    const withdrawFailing = () =>
      call('/consent', { ...body, body: JSON.stringify(withdraw) }, failing);
    expect((await withdrawFailing()).status).toBe(500);
    expect(await stored('s8')).toHaveLength(1);
    await cron();
    expect(await stored('s8')).toEqual([]);

    await share(phone, true);
    await upload(phone, 's8', trace('s8'));
    expect((await withdrawFailing()).status).toBe(500);
    await share(phone, true);
    expect(await stored('s8')).toEqual([]);
    expect(await rows(you)).toEqual([]);
  });

  it('deletes what was shared when sharing stops, and when the account is deleted', async () => {
    const { cookie: phone, id: you } = await someone();
    await share(phone, true);
    await push(phone, [done('w2', null, ['s4', 's5'])]);
    await upload(phone, 's4', trace('s4'));
    const { cookie: bobs, id: bob1 } = await someone();
    await share(bobs, true);
    await push(bobs, [done('w3', null, ['s6'])]);
    await upload(bobs, 's6', trace('s6'));

    await share(phone, false);
    expect(await stored('s4', 's5')).toEqual([]);
    expect(await rows(you)).toEqual([]);
    expect((await upload(phone, 's5', trace('s5'))).status).toBe(403);

    await call('/account', { method: 'DELETE', headers: { cookie: bobs } });
    expect(await stored('s6')).toHaveLength(1);
    await cron();
    expect(await stored('s6')).toEqual([]);
    expect(await rows(bob1)).toEqual([]);
  });

  it('keeps a long hold of several MB, takes no more once an account has shared 1 GB today, and takes it the next UTC day', async () => {
    const { cookie: phone, id: you } = await someone();
    await share(phone, true);
    await push(phone, [done('w-hold', null, ['s-hold', 's-more'])]);
    await pretendShared(you, 'earlier', GB - MB);
    const hold = trace('s-hold', undefined, undefined, 9000);
    expect(hold.length).toBeGreaterThan(3 * MB);
    expect((await upload(phone, 's-hold', hold)).status).toBe(204);

    const more = await upload(phone, 's-more', trace('s-more'));
    expect(more.status).toBe(403);
    expect(await more.json()).toEqual({ error: 'this account has shared all it may today' });
    expect(await stored('s-hold', 's-more')).toEqual(['traces/s-hold.sht']);

    await env.DB.prepare('update traces set uploaded_at = uploaded_at - ? where user_id = ?')
      .bind(DAY, you)
      .run();
    expect((await upload(phone, 's-more', trace('s-more'))).status).toBe(204);
  }, 20_000);

  it('warns from the hourly Cron when the database or the traces near what they should hold', async () => {
    const { cookie: phone, id: you } = await someone();
    await share(phone, true);
    await cron();
    expect(Sentry.captureMessage).not.toHaveBeenCalled();

    await midnightCron({ ...env, DB: holding(9 * GB) });
    expect(Sentry.captureMessage).toHaveBeenCalledWith('storage near its limit', {
      level: 'warning',
      extra: { databaseBytes: 9 * GB, traceBytes: expect.any(Number) },
    });
    vi.mocked(Sentry.captureMessage).mockClear();

    await pretendShared(you, 'huge', 51 * GB, Date.now() - DAY);
    await cron();
    expect(Sentry.captureMessage).toHaveBeenCalledWith('storage near its limit', {
      level: 'warning',
      extra: {
        databaseBytes: expect.any(Number),
        traceBytes: expect.toSatisfy((b: number) => b > 51 * GB),
      },
    });
    await env.DB.prepare("delete from traces where set_id = 'huge'").run();
  });

  it('warns from the hourly Cron when accounts met a daily budget today, with how many', async () => {
    const [sent, sentYesterday, shared, sharedYesterday] = await Promise.all(
      Array.from({ length: 4 }, () => someone()),
    );
    const today = new Date().toISOString().slice(0, 10);
    const syncUsage = (userId: string, day: string) =>
      env.DB.prepare('insert into sync_usage (user_id, day, bytes) values (?, ?, ?)')
        .bind(userId, day, 10 * MB)
        .run();
    await syncUsage(sent.id, today);
    await syncUsage(sentYesterday.id, addDays(today, -1));
    await pretendShared(shared.id, 'a-gig', GB);
    await pretendShared(sharedYesterday.id, 'a-gig-yesterday', GB, Date.now() - DAY);
    await cron();
    expect(Sentry.captureMessage).toHaveBeenCalledWith('accounts at a daily budget', {
      level: 'warning',
      extra: { syncAccounts: 1, traceAccounts: 1 },
    });
    await env.DB.batch([
      env.DB.prepare("delete from traces where write_id = 'pretend'"),
      env.DB.prepare('delete from sync_usage'),
    ]);
  });

  it('takes 60 uploads a minute from one account', async () => {
    const { cookie: phone } = await someone();
    const send = async () => (await upload(phone, 's1', trace('s1'))).status;
    const passed = await passedBeforeLimit(send, 60);
    expect(passed).toBeGreaterThanOrEqual(60);
    expect(passed).toBeLessThanOrEqual(120);
  }, 20_000);
});
