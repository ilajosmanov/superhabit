import { describe, expect, it } from 'vite-plus/test';

import { backUp, done, push } from '../__fixtures__/outbox';
import {
  anonymously,
  call,
  env,
  idOf,
  link,
  me,
  midnightCron,
  revenuecat,
  signIn,
  someone,
} from '../__fixtures__/worker';

const DAY = 86_400_000;

const askUpload = (
  cookie: string,
  setId: string,
  take: number | string = 0,
  type = 'mp4',
  size = 1024,
) =>
  call(`/videos/${setId}/${take}.${type}/upload?size=${size}`, {
    method: 'POST',
    headers: { cookie },
  });
const confirm = (cookie: string, setId: string, take = 0, type = 'mp4') =>
  call(`/videos/${setId}/${take}.${type}`, { method: 'PUT', headers: { cookie } });
const askPlay = (cookie: string, setId: string, take = 0, type = 'mp4', range?: string) =>
  call(`/videos/${setId}/${take}.${type}`, {
    headers: range ? { cookie, range } : { cookie },
  });
const dropAll = (cookie: string, bindings = env) =>
  call('/videos', { method: 'DELETE', headers: { cookie } }, bindings);
const withBucket = (bucket: Partial<Pick<R2Bucket, 'list' | 'delete' | 'head'>>) => ({
  ...env,
  VIDEOS: new Proxy(env.VIDEOS, {
    get: (real, name) =>
      (name === 'list' || name === 'delete' || name === 'head' ? bucket[name] : undefined) ??
      Reflect.get(real, name),
  }),
});

async function send(cookie: string, setId: string, take = 0, type = 'mp4') {
  const answer = await askUpload(cookie, setId, take, type);
  expect(answer.status).toBe(200);
  const { url } = await answer.json<{ url: string }>();
  const key = decodeURIComponent(new URL(url).pathname).replace(`/${env.VIDEOS_BUCKET_NAME}/`, '');
  await env.VIDEOS.put(key, new Uint8Array(1024));
  return key;
}

async function upload(cookie: string, setId: string, take = 0, type = 'mp4') {
  const key = await send(cookie, setId, take, type);
  expect((await confirm(cookie, setId, take, type)).status).toBe(204);
  return key;
}

const keysOf = async (userId: string) =>
  (await env.VIDEOS.list({ prefix: `videos/${userId}/` })).objects.map((o) => o.key);
const queued = async () =>
  (await env.DB.prepare('select key from video_removals').all<{ key: string }>()).results.map(
    (row) => row.key,
  );
const queuedUnder = async (userId: string) =>
  (await queued()).filter((key) => key.startsWith(`videos/${userId}/`));
const r2Down = withBucket({
  async delete() {
    throw new Error('R2 is down');
  },
});

function afterRemoving(key: string, hook: () => Promise<void>) {
  let fired = false;
  return withBucket({
    async delete(keys) {
      await env.VIDEOS.delete(keys);
      if (!fired && (keys === key || (Array.isArray(keys) && keys.includes(key)))) {
        fired = true;
        await hook();
      }
    },
  });
}

function beforeFirst(query: string, hook: () => Promise<void>) {
  let fired = false;
  return {
    ...env,
    DB: new Proxy(env.DB, {
      get: (real, name) => {
        if (name === 'prepare') {
          return (sql: string) => {
            const statement = real.prepare(sql);
            if (fired || !sql.startsWith(query)) return statement;
            fired = true;
            return {
              bind: (...values: unknown[]) => {
                const bound = statement.bind(...values);
                return {
                  run: async () => {
                    await hook();
                    return bound.run();
                  },
                };
              },
            };
          };
        }
        const value = Reflect.get(real, name);
        return typeof value === 'function' ? value.bind(real) : value;
      },
    }),
  };
}

const pull = async (cookie: string, after: number) =>
  (await call(`/sync?after=${after}`, { headers: { cookie } })).json<{
    cursor: number;
    rows: { entity: string; row: object }[];
  }>();
async function pulled(cookie: string, entity = 'video', after = 0) {
  const page = await pull(cookie, after);
  return page.rows.filter((r) => r.entity === entity).map((r) => r.row);
}
const cursorOf = async (cookie: string) => (await pull(cookie, 0)).cursor;

const proEnded = (userId: string, at: number) =>
  env.DB.prepare('update video_keepers set pro_ended_at = ?, checked_at = 0 where user_id = ?')
    .bind(at, userId)
    .run();
const checkedLongAgo = (userId: string) =>
  env.DB.prepare('update video_keepers set checked_at = 0 where user_id = ?').bind(userId).run();

describe('videos: Pro backs up a set', () => {
  it('signs an upload only for a synced set of a Pro account, and keeps what landed', async () => {
    const { cookie: phone, id: you } = await someone();
    revenuecat.customers.set(you, 'none');
    await push(phone, [backUp(true), done('vw1', null, ['vs1', 'vs2'])]);
    expect((await askUpload(phone, 'vs1')).status).toBe(402);

    revenuecat.customers.set(you, Date.now() + 365 * DAY);
    await push(phone, [backUp(false)]);
    expect((await askUpload(phone, 'vs1')).status).toBe(403);
    await push(phone, [backUp(true)]);
    expect(await pulled(phone, 'video_backup')).toEqual([{ id: 'mine', on: true }]);
    expect((await askUpload(phone, 'not-synced')).status).toBe(409);
    const answer = await askUpload(phone, 'vs1', 2);
    const { url } = await answer.json<{ url: string }>();
    const signed = new URL(url);
    expect(signed.origin).toBe(env.R2_ENDPOINT);
    expect(signed.pathname.startsWith(`/${env.VIDEOS_BUCKET_NAME}/videos/${you}/`)).toBe(true);
    expect(signed.searchParams.get('X-Amz-Expires')).toBe('3600');
    expect(signed.searchParams.get('X-Amz-Signature')).toMatch(/^[0-9a-f]{64}$/);
    expect(signed.searchParams.get('X-Amz-SignedHeaders')).toBe('content-length;host');

    expect((await confirm(phone, 'vs1', 2)).status).toBe(409);
    const first = await upload(phone, 'vs1', 2);
    const second = await upload(phone, 'vs2', 0, 'mov');
    expect(await keysOf(you)).toEqual([first, second].sort());
    expect(await pulled(phone)).toEqual([
      { id: 'vs1:2', setId: 'vs1', take: 2, type: 'mp4' },
      { id: 'vs2:0', setId: 'vs2', take: 0, type: 'mov' },
    ]);
    expect(await me(phone)).toMatchObject({ cloudVideos: 2 });

    expect((await askUpload(phone, 'vs1', -1)).status).toBe(400);
    expect((await askUpload(phone, 'vs1', 0, 'avi')).status).toBe(400);
    expect((await askUpload(phone, 'a/b')).status).toBe(404);
  });

  it('refuses a take over 300 MB, asked for or landed, and keeps none of it', async () => {
    const { cookie: phone, id: you } = await someone();
    await push(phone, [backUp(true), done('vw30', null, ['vs30'])]);
    expect((await askUpload(phone, 'vs30', 0, 'mp4', 300 * 1024 ** 2 + 1)).status).toBe(413);
    expect((await askUpload(phone, 'vs30', 0, 'mp4', 0)).status).toBe(400);

    await send(phone, 'vs30');
    const huge = withBucket({
      head: async (key: string) => {
        const real = await env.VIDEOS.head(key);
        return (
          real &&
          new Proxy(real, {
            get: (o, name) => (name === 'size' ? 300 * 1024 ** 2 + 1 : Reflect.get(o, name)),
          })
        );
      },
    });
    const answer = await call(
      '/videos/vs30/0.mp4',
      { method: 'PUT', headers: { cookie: phone } },
      huge,
    );
    expect(answer.status).toBe(413);
    expect(await keysOf(you)).toEqual([]);
    expect(await me(phone)).toMatchObject({ cloudVideos: 0 });
  });

  it('keeps one file per take when a take is sent again as the other type', async () => {
    const { cookie: phone, id: you } = await someone();
    await push(phone, [backUp(true), done('vw9', null, ['vs11'])]);
    await upload(phone, 'vs11');
    const latest = await upload(phone, 'vs11', 0, 'mov');

    expect(await keysOf(you)).toEqual([latest]);
    expect(await pulled(phone)).toEqual([{ id: 'vs11:0', setId: 'vs11', take: 0, type: 'mov' }]);
    expect((await askPlay(phone, 'vs11', 0, 'mov')).headers.get('content-type')).toBe(
      'video/quicktime',
    );
  });

  it('refuses a take confirmed while backup is off, and keeps a take already backed up', async () => {
    const { cookie: phone, id: you } = await someone();
    await push(phone, [backUp(true), done('vw10', null, ['vs12', 'vs13'])]);
    const kept = await upload(phone, 'vs12');
    await send(phone, 'vs13');

    await push(phone, [backUp(false)]);
    expect(await (await confirm(phone, 'vs13')).json()).toEqual({ error: 'video backup is off' });
    expect((await confirm(phone, 'vs12')).status).toBe(403);
    expect(await keysOf(you)).toEqual([kept]);
    expect((await askPlay(phone, 'vs12')).status).toBe(200);
    expect(await pulled(phone)).toEqual([{ id: 'vs12:0', setId: 'vs12', take: 0, type: 'mp4' }]);
  });

  it('queues a take refused while backup is off when R2 cannot delete it, and the next Cron run deletes it', async () => {
    const { cookie: phone, id: you } = await someone();
    await push(phone, [backUp(true), done('vw32', null, ['vs37'])]);
    const key = await send(phone, 'vs37');
    await push(phone, [backUp(false)]);

    expect(
      (await call('/videos/vs37/0.mp4', { method: 'PUT', headers: { cookie: phone } }, r2Down))
        .status,
    ).toBe(403);
    expect(await keysOf(you)).toEqual([key]);
    expect(await queued()).toContain(key);
    await midnightCron();
    expect(await keysOf(you)).toEqual([]);
    expect(await queued()).not.toContain(key);
  });

  it("plays only the account's own videos, answering a player's byte ranges and ignoring ones it can't read", async () => {
    const { cookie: phone } = await someone();
    const { cookie: other } = await someone();
    await push(phone, [backUp(true), done('vw2', null, ['vs3'])]);
    await upload(phone, 'vs3');

    const answer = await askPlay(phone, 'vs3');
    expect(answer.status).toBe(200);
    expect(answer.headers.get('content-type')).toBe('video/mp4');
    expect(answer.headers.get('content-length')).toBe('1024');
    expect((await answer.arrayBuffer()).byteLength).toBe(1024);
    const part = await askPlay(phone, 'vs3', 0, 'mp4', 'bytes=100-199');
    expect(part.status).toBe(206);
    expect(part.headers.get('content-range')).toBe('bytes 100-199/1024');
    expect((await part.arrayBuffer()).byteLength).toBe(100);
    const rest = await askPlay(phone, 'vs3', 0, 'mp4', 'bytes=1000-');
    expect(rest.headers.get('content-range')).toBe('bytes 1000-1023/1024');
    expect((await askPlay(phone, 'vs3', 0, 'mp4', 'bytes=-24')).headers.get('content-range')).toBe(
      'bytes 1000-1023/1024',
    );
    const clamped = await askPlay(phone, 'vs3', 0, 'mp4', 'bytes=1000-5000');
    expect(clamped.headers.get('content-range')).toBe('bytes 1000-1023/1024');
    expect((await clamped.arrayBuffer()).byteLength).toBe(24);
    for (const past of ['bytes=1024-', 'bytes=2000-3000', 'bytes=-0']) {
      const answer = await askPlay(phone, 'vs3', 0, 'mp4', past);
      expect(answer.status).toBe(416);
      expect(answer.headers.get('content-range')).toBe('bytes */1024');
    }
    for (const unread of ['bytes=abc', 'bytes=0-1,5-6', 'items=0-5', 'bytes=5-2']) {
      const answer = await askPlay(phone, 'vs3', 0, 'mp4', unread);
      expect(answer.status).toBe(200);
      expect((await answer.arrayBuffer()).byteLength).toBe(1024);
    }
    expect((await askPlay(phone, 'vs3', 1)).status).toBe(404);
    expect((await askPlay(other, 'vs3')).status).toBe(404);
  });

  it('deletes every backed-up video when asked: every phone hears they are gone and backup is off', async () => {
    const { cookie: phone, id: you } = await someone();
    await push(phone, [backUp(true), done('vw3', null, ['vs4', 'vs5'])]);
    await upload(phone, 'vs4');
    await upload(phone, 'vs5', 1);
    expect(await keysOf(you)).toHaveLength(2);
    const cursor = await cursorOf(phone);

    expect((await dropAll(phone)).status).toBe(204);
    expect(await keysOf(you)).toEqual([]);
    const gone = await pulled(phone, 'video', cursor);
    expect(gone).toHaveLength(2);
    expect(gone).toEqual(
      expect.arrayContaining([
        { id: 'vs4:0', gone: true },
        { id: 'vs5:1', gone: true },
      ]),
    );
    expect(await pulled(phone, 'video_backup')).toEqual([{ id: 'mine', on: false }]);
    expect((await askPlay(phone, 'vs4')).status).toBe(404);
    expect((await askUpload(phone, 'vs4')).status).toBe(403);
    expect(await me(phone)).toMatchObject({ videosDeleteOn: null, cloudVideos: 0 });
  });

  it('deletes takes sent but never confirmed, and refuses one confirmed after the delete', async () => {
    const { cookie: phone, id: you } = await someone();
    await push(phone, [backUp(true), done('vw11', null, ['vs14', 'vs15'])]);
    await send(phone, 'vs14');
    const late = (await (await askUpload(phone, 'vs15')).json<{ url: string }>()).url;

    expect((await dropAll(phone)).status).toBe(204);
    expect(await keysOf(you)).toEqual([]);
    const key = decodeURIComponent(new URL(late).pathname).replace(
      `/${env.VIDEOS_BUCKET_NAME}/`,
      '',
    );
    await env.VIDEOS.put(key, new Uint8Array(1024));
    expect((await confirm(phone, 'vs15')).status).toBe(403);
    expect(await keysOf(you)).toEqual([]);
    expect(await pulled(phone)).toEqual([]);
  });

  it('changes nothing when R2 cannot list the folder or D1 fails the delete, and the next delete finishes', async () => {
    const { cookie: phone, id: you } = await someone();
    await push(phone, [backUp(true), done('vw31', null, ['vs34'])]);
    const kept = await upload(phone, 'vs34');
    const sent = await send(phone, 'vs34', 1);
    const untouched = async () => {
      expect(await pulled(phone, 'video_backup')).toEqual([{ id: 'mine', on: true }]);
      expect(await pulled(phone)).toEqual([{ id: 'vs34:0', setId: 'vs34', take: 0, type: 'mp4' }]);
      expect(await me(phone)).toMatchObject({ cloudVideos: 1 });
      expect(await keysOf(you)).toEqual([kept, sent].sort());
      expect(await queuedUnder(you)).toEqual([]);
    };
    const cannotList = withBucket({
      async list() {
        throw new Error('R2 is down');
      },
    });
    let dropping = false;
    const d1Fails = {
      ...env,
      DB: new Proxy(env.DB, {
        get: (real, name) => {
          if (name === 'prepare') {
            return (query: string) => {
              dropping ||= query.startsWith('delete from "videos"');
              return real.prepare(query);
            };
          }
          if (name === 'batch') {
            return (statements: D1PreparedStatement[]) =>
              real.batch(
                dropping ? [...statements, real.prepare('select * from d1_is_down')] : statements,
              );
          }
          const value = Reflect.get(real, name);
          return typeof value === 'function' ? value.bind(real) : value;
        },
      }),
    };

    expect((await dropAll(phone, cannotList)).status).toBe(500);
    await untouched();
    expect((await dropAll(phone, d1Fails)).status).toBe(500);
    expect(dropping).toBe(true);
    await untouched();
    expect((await dropAll(phone)).status).toBe(204);
    expect(await keysOf(you)).toEqual([]);
    expect(await queuedUnder(you)).toEqual([]);
    expect(await pulled(phone)).toEqual([{ id: 'vs34:0', gone: true }]);
  });

  it('tells other phones the videos are gone before their files are deleted', async () => {
    const { cookie: phone, id: you } = await someone();
    await push(phone, [backUp(true), done('vw20', null, ['vs25'])]);
    await upload(phone, 'vs25');
    const cursor = await cursorOf(phone);
    let seen: object[] = [];
    const watching = withBucket({
      async delete(keys) {
        seen = await pulled(phone, 'video', cursor);
        return env.VIDEOS.delete(keys);
      },
    });

    expect((await dropAll(phone, watching)).status).toBe(204);
    expect(seen).toEqual([{ id: 'vs25:0', gone: true }]);
    expect(await keysOf(you)).toEqual([]);
  });

  it('has every phone hear the videos are gone when D1 fails after their files are deleted', async () => {
    const { cookie: phone, id: you } = await someone();
    await push(phone, [backUp(true), done('vw23', null, ['vs28'])]);
    await upload(phone, 'vs28');
    let filesGone = false;
    let failed = false;
    const broken = {
      ...withBucket({
        async delete(keys) {
          await env.VIDEOS.delete(keys);
          filesGone = true;
        },
      }),
      DB: new Proxy(env.DB, {
        get: (real, name) => {
          if (name === 'prepare' && filesGone && !failed) {
            return () => {
              failed = true;
              throw new Error('D1 is down');
            };
          }
          const value = Reflect.get(real, name);
          return typeof value === 'function' ? value.bind(real) : value;
        },
      }),
    };

    expect((await dropAll(phone, broken)).status).toBe(204);
    expect(failed).toBe(true);
    expect(await keysOf(you)).toEqual([]);
    expect(await pulled(phone)).toEqual([{ id: 'vs28:0', gone: true }]);
    expect(await me(phone)).toMatchObject({ cloudVideos: 0 });
    expect(await queuedUnder(you)).toHaveLength(1);
    await midnightCron();
    expect(await keysOf(you)).toEqual([]);
    expect(await queuedUnder(you)).toEqual([]);
  });

  it.each(['before', 'during'] as const)(
    'keeps a new backup when the old cleanup runs %s confirmation',
    async (when) => {
      const { cookie: phone } = await someone();
      await push(phone, [backUp(true), done('vw24', null, ['vs29'])]);
      const old = await upload(phone, 'vs29');
      expect((await dropAll(phone, r2Down)).status).toBe(204);
      await push(phone, [backUp(true)]);
      const fresh = await send(phone, 'vs29');

      if (when === 'before') await midnightCron();
      const racing = withBucket({
        async head(key) {
          const object = await env.VIDEOS.head(key);
          if (when === 'during' && key === fresh) await midnightCron();
          return object;
        },
      });
      const confirmation = await call(
        '/videos/vs29/0.mp4',
        { method: 'PUT', headers: { cookie: phone } },
        racing,
      );

      expect(confirmation.status).toBe(204);
      expect((await askPlay(phone, 'vs29')).status).toBe(200);
      expect(await pulled(phone)).toEqual([{ id: 'vs29:0', setId: 'vs29', take: 0, type: 'mp4' }]);
      expect(await env.VIDEOS.head(old)).toBeNull();
    },
  );

  it('refuses a confirmation after its upload was revoked, even if backup is on again', async () => {
    const { cookie: phone } = await someone();
    await push(phone, [backUp(true), done('vw34', null, ['vs39'])]);
    const uploaded = await send(phone, 'vs39');
    const racing = withBucket({
      async head(key) {
        const object = await env.VIDEOS.head(key);
        if (key === uploaded) {
          expect((await dropAll(phone)).status).toBe(204);
          await push(phone, [backUp(true)]);
        }
        return object;
      },
    });

    const answer = await call(
      '/videos/vs39/0.mp4',
      { method: 'PUT', headers: { cookie: phone } },
      racing,
    );
    expect(answer.status).toBe(503);
    expect(await pulled(phone)).toEqual([]);
    expect((await askPlay(phone, 'vs39')).status).toBe(404);
    await upload(phone, 'vs39');
    expect((await askPlay(phone, 'vs39')).status).toBe(200);
  });

  it('cleans up an expired link that uploads after deletion and never confirms', async () => {
    const { cookie: phone, id: you } = await someone();
    await push(phone, [backUp(true), done('vw36', null, ['vs41'])]);
    const key = await send(phone, 'vs41');
    expect((await dropAll(phone)).status).toBe(204);
    await env.VIDEOS.put(key, new Uint8Array(1024));
    await env.DB.prepare('update video_uploads set expires_at = 0 where user_id = ?')
      .bind(you)
      .run();

    await midnightCron();

    expect(await env.VIDEOS.head(key)).toBeNull();
  });

  it('deletes a take confirmed while the delete lists the folder, and phones hear it is gone', async () => {
    const { cookie: phone, id: you } = await someone();
    await push(phone, [backUp(true), done('vw12', null, ['vs16'])]);
    await send(phone, 'vs16');
    let confirmed = 0;
    const deleting = withBucket({
      async list(options) {
        confirmed ||= (await confirm(phone, 'vs16')).status;
        return env.VIDEOS.list(options);
      },
    });

    expect((await dropAll(phone, deleting)).status).toBe(204);
    expect(confirmed).toBe(204);
    expect(await keysOf(you)).toEqual([]);
    expect((await askPlay(phone, 'vs16')).status).toBe(404);
    expect(await pulled(phone)).toEqual([{ id: 'vs16:0', gone: true }]);
  });

  it('deletes more files than one R2 listing or delete call holds', async () => {
    const { cookie: phone, id: you } = await someone();
    await push(phone, [backUp(true), done('vw13', null, ['vs17'])]);
    await upload(phone, 'vs17');
    await Promise.all(
      Array.from({ length: 1001 }, (_, take) =>
        env.VIDEOS.put(`videos/${you}/unconfirmed-${take}.mp4`, new Uint8Array(1)),
      ),
    );
    let deletes = 0;
    const likeR2 = withBucket({
      async delete(keys) {
        deletes++;
        if (keys.length > 1000) throw new Error('R2 deletes at most 1000 keys at once');
        return env.VIDEOS.delete(keys);
      },
    });

    expect((await dropAll(phone, likeR2)).status).toBe(204);
    expect(deletes).toBe(1);
    expect((await keysOf(you)).length).toBeGreaterThan(0);
    await midnightCron(likeR2);
    expect(await keysOf(you)).toEqual([]);
    expect(await queuedUnder(you)).toEqual([]);
  }, 30_000);

  it('keeps what a Cron run deleted when R2 fails on a later batch, and finishes on the next run', async () => {
    const { cookie: phone, id: you } = await someone();
    await push(phone, [backUp(true), done('vw25', null, ['vs30'])]);
    await upload(phone, 'vs30');
    await Promise.all(
      Array.from({ length: 1001 }, (_, take) =>
        env.VIDEOS.put(`videos/${you}/unconfirmed-${take}.mp4`, new Uint8Array(1)),
      ),
    );
    let deletes = 0;
    const laterFails = withBucket({
      async delete(keys) {
        if (++deletes > 1) throw new Error('R2 is down');
        return env.VIDEOS.delete(keys);
      },
    });

    expect((await dropAll(phone, r2Down)).status).toBe(204);
    expect(await queuedUnder(you)).toHaveLength(1002);
    expect((await askPlay(phone, 'vs30')).status).toBe(404);
    expect(await me(phone)).toMatchObject({ cloudVideos: 0 });
    await expect(midnightCron(laterFails)).rejects.toThrow('hourly Cron');
    expect(deletes).toBe(2);
    const left = await queuedUnder(you);
    expect(left.length).toBeGreaterThan(0);
    expect(left.length).toBeLessThan(1002);
    await midnightCron();
    expect(await keysOf(you)).toEqual([]);
    expect(await queuedUnder(you)).toEqual([]);
  }, 30_000);
});

describe('videos: after Pro ends', () => {
  it('keeps them 30 days from the first check without Pro, and forgets the end if Pro comes back', async () => {
    const { cookie: phone, id: you } = await someone();
    await push(phone, [backUp(true), done('vw4', null, ['vs6'])]);
    await upload(phone, 'vs6');
    expect(await me(phone)).toMatchObject({ videosDeleteOn: null });

    revenuecat.customers.set(you, 'none');
    await env.DB.prepare('delete from pro_until where user_id = ?').bind(you).run();
    await checkedLongAgo(you);
    const before = Date.now();
    await midnightCron();
    const answer = await me(phone);
    if (typeof answer === 'number') throw new Error(`/me answered ${answer}`);
    const { videosDeleteOn } = answer;
    expect(videosDeleteOn).toBeGreaterThanOrEqual(before + 30 * DAY);
    expect(videosDeleteOn).toBeLessThanOrEqual(Date.now() + 30 * DAY);

    await checkedLongAgo(you);
    await midnightCron();
    expect(await me(phone)).toMatchObject({ videosDeleteOn });

    revenuecat.customers.set(you, Date.now() + 365 * DAY);
    await checkedLongAgo(you);
    await midnightCron();
    expect(await me(phone)).toMatchObject({ videosDeleteOn: null });
    expect(await keysOf(you)).toHaveLength(1);
  });

  it('deletes them once 30 days have passed without Pro', async () => {
    const { cookie: phone, id: you } = await someone();
    await push(phone, [backUp(true), done('vw5', null, ['vs7'])]);
    await upload(phone, 'vs7');
    revenuecat.customers.set(you, 'none');
    await env.DB.prepare('delete from pro_until where user_id = ?').bind(you).run();

    await proEnded(you, Date.now() - 29 * DAY);
    await midnightCron();
    expect(await keysOf(you)).toHaveLength(1);

    await proEnded(you, Date.now() - 30 * DAY - 1);
    await midnightCron();
    expect(await keysOf(you)).toEqual([]);
    expect(
      (await env.DB.prepare('select * from videos where user_id = ?').bind(you).all()).results,
    ).toEqual([]);
    expect(await me(phone)).toMatchObject({ videosDeleteOn: null, cloudVideos: 0 });

    revenuecat.customers.set(you, Date.now() + 365 * DAY);
    expect(await pulled(phone)).toEqual([{ id: 'vs7:0', gone: true }]);
  });

  it('confirms no take without Pro, so the 30 days keep running', async () => {
    const { cookie: phone, id: you } = await someone();
    await push(phone, [backUp(true), done('vw14', null, ['vs18', 'vs20'])]);
    const kept = await upload(phone, 'vs18');
    await send(phone, 'vs20');
    revenuecat.customers.set(you, 'none');
    await env.DB.prepare('delete from pro_until where user_id = ?').bind(you).run();
    await proEnded(you, Date.now() - 31 * DAY);

    expect((await confirm(phone, 'vs18')).status).toBe(402);
    expect((await confirm(phone, 'vs20')).status).toBe(402);
    expect(await keysOf(you)).toEqual([kept]);
    await midnightCron();
    expect(await keysOf(you)).toEqual([]);
  });

  it('deletes a take sent but never confirmed 30 days after Pro ends', async () => {
    const { cookie: phone, id: you } = await someone();
    await push(phone, [backUp(true), done('vw16', null, ['vs21'])]);
    await send(phone, 'vs21');
    revenuecat.customers.set(you, 'none');
    await env.DB.prepare('delete from pro_until where user_id = ?').bind(you).run();
    await proEnded(you, Date.now() - 31 * DAY);

    await midnightCron();
    expect(await keysOf(you)).toEqual([]);
  });

  it('never deletes while RevenueCat cannot answer, and asks again only the next day', async () => {
    const { cookie: phone, id: you } = await someone();
    await push(phone, [backUp(true), done('vw6', null, ['vs8'])]);
    await upload(phone, 'vs8');
    revenuecat.customers.set(you, 'down');
    await env.DB.prepare('delete from pro_until where user_id = ?').bind(you).run();
    await proEnded(you, Date.now() - 60 * DAY);

    const swept = await midnightCron().then(
      () => 'ran',
      () => 'failed',
    );
    expect(await keysOf(you)).toHaveLength(1);
    expect(swept).toBe('failed');
    revenuecat.asked.length = 0;
    await midnightCron();
    expect(revenuecat.asked).not.toContain(you);
    revenuecat.customers.set(you, Date.now() + 365 * DAY);
  });
});

describe('videos: the account goes', () => {
  it('drops or checks at most 50 accounts a run, deleted accounts first', async () => {
    const { cookie: phone, id: lapsed } = await someone();
    await push(phone, [backUp(true), done('vw19', null, ['vs24'])]);
    await upload(phone, 'vs24');
    revenuecat.customers.set(lapsed, 'none');
    await env.DB.prepare('delete from pro_until where user_id = ?').bind(lapsed).run();
    await proEnded(lapsed, Date.now() - 31 * DAY);
    const statement = (sql: string, id: string) => env.DB.prepare(sql).bind(id);
    await env.DB.batch(
      Array.from({ length: 30 }, (_, n) => [
        statement(
          "insert into videos (user_id, set_id, take, type, key) values (?, 's', 0, 'mp4', 'k')",
          `long-gone-videos-${n}`,
        ),
        statement(
          'insert into video_backups (user_id, backing_up) values (?, 1)',
          `long-gone-backups-${n}`,
        ),
      ]).flat(),
    );
    const left = async () =>
      (
        await env.DB.prepare(
          "select (select count(*) from videos where user_id like 'long-gone-%') + (select count(*) from video_backups where user_id like 'long-gone-%') as n",
        ).first<{ n: number }>()
      )?.n;

    await midnightCron();
    expect(await left()).toBe(10);
    expect(await keysOf(lapsed)).toHaveLength(1);
    await midnightCron();
    expect(await left()).toBe(0);
    expect(await keysOf(lapsed)).toEqual([]);
  }, 20_000);

  it('deletes a deleted account’s files on the next run when R2 failed to delete them', async () => {
    const { cookie: phone, id: you } = await someone();
    await push(phone, [backUp(true), done('vw21', null, ['vs26'])]);
    await upload(phone, 'vs26');
    await call('/account', { method: 'DELETE', headers: { cookie: phone } });

    await expect(midnightCron(r2Down)).rejects.toThrow();
    expect(await keysOf(you)).toHaveLength(1);
    expect(await queuedUnder(you)).toHaveLength(1);
    await midnightCron();
    expect(await keysOf(you)).toEqual([]);
    expect(await queuedUnder(you)).toEqual([]);
  });

  it('keeps deleting other accounts when R2 cannot list one, and finishes that one on the next run', async () => {
    const accounts = [await someone(), await someone()];
    for (const [n, { cookie }] of accounts.entries()) {
      await push(cookie, [backUp(true), done(`vw-gone-${n}`, null, [`vs-gone-${n}`])]);
      await upload(cookie, `vs-gone-${n}`);
      await call('/account', { method: 'DELETE', headers: { cookie } });
    }
    const [failing, other] = accounts;
    const flaky = withBucket({
      async list(options) {
        if (options?.prefix === `videos/${failing?.id}/`) throw new Error('R2 is down');
        return env.VIDEOS.list(options);
      },
    });

    await expect(midnightCron(flaky)).rejects.toThrow();
    expect(await keysOf(failing?.id ?? '')).toHaveLength(1);
    expect(await keysOf(other?.id ?? '')).toEqual([]);
    await midnightCron();
    expect(await keysOf(failing?.id ?? '')).toEqual([]);
    expect(await queuedUnder(failing?.id ?? '')).toEqual([]);
  });

  it('deletes the files of a deleted account', async () => {
    const { cookie: phone, id: you } = await someone();
    await push(phone, [backUp(true), done('vw7', null, ['vs9'])]);
    await upload(phone, 'vs9');

    expect((await call('/account', { method: 'DELETE', headers: { cookie: phone } })).status).toBe(
      204,
    );
    await midnightCron();
    expect(await keysOf(you)).toEqual([]);
    expect(
      (await env.DB.prepare('select * from videos where user_id = ?').bind(you).all()).results,
    ).toEqual([]);
  });

  it('moves an anonymous account’s videos to the Google account it links to', async () => {
    const anonymous = await anonymously();
    await push(anonymous, [backUp(true), done('vw8', null, ['vs10'])]);
    const key = await upload(anonymous, 'vs10');

    const google = await link(
      { sub: 'google-video-linker', email: 'linker@example.com', name: 'Lin Ker' },
      anonymous,
    );
    expect((await askPlay(google, 'vs10')).status).toBe(200);
    await midnightCron();
    expect((await env.VIDEOS.head(key))?.size).toBe(1024);

    expect((await dropAll(google)).status).toBe(204);
    expect(await env.VIDEOS.head(key)).toBeNull();
  });

  it('deletes the files on the next Cron run when R2 fails during the delete, a moved take’s under the anonymous prefix too', async () => {
    const anonymous = await anonymously();
    await push(anonymous, [backUp(true), done('vw22', null, ['vs27'])]);
    const moved = await upload(anonymous, 'vs27');
    const google = await link(
      { sub: 'google-video-retry', email: 'retry@example.com', name: 'Re Try' },
      anonymous,
    );
    await push(google, [done('vw26', null, ['vs31'])]);
    const own = await upload(google, 'vs31');

    expect((await dropAll(google, r2Down)).status).toBe(204);
    expect((await askPlay(google, 'vs27')).status).toBe(404);
    expect(await me(google)).toMatchObject({ cloudVideos: 0 });
    expect(await env.VIDEOS.head(moved)).not.toBeNull();
    await midnightCron();
    expect(await env.VIDEOS.head(moved)).toBeNull();
    expect(await env.VIDEOS.head(own)).toBeNull();
    expect(await queued()).not.toContain(moved);
    expect(await queued()).not.toContain(own);
  });

  it('deletes a replaced take’s old file on the next Cron run when R2 fails to delete it at once', async () => {
    const anonymous = await anonymously();
    await push(anonymous, [backUp(true), done('vw27', null, ['vs32'])]);
    const old = await upload(anonymous, 'vs32');
    const google = await link(
      { sub: 'google-video-replace', email: 'replace@example.com', name: 'Re Place' },
      anonymous,
    );
    await send(google, 'vs32', 0, 'mov');

    expect(
      (await call('/videos/vs32/0.mov', { method: 'PUT', headers: { cookie: google } }, r2Down))
        .status,
    ).toBe(204);
    expect(await env.VIDEOS.head(old)).not.toBeNull();
    expect(await queued()).toContain(old);
    await midnightCron();
    expect(await env.VIDEOS.head(old)).toBeNull();
    expect((await askPlay(google, 'vs32', 0, 'mov')).status).toBe(200);
    expect(await queued()).not.toContain(old);
  });

  it('keeps a take’s file when a link moves it to Google while the anonymous account deletes its videos', async () => {
    const anonymous = await anonymously();
    await push(anonymous, [backUp(true), done('vw28', null, ['vs33'])]);
    const key = await upload(anonymous, 'vs33');
    let google = '';
    let deletingRows = false;
    const linking = {
      ...env,
      DB: new Proxy(env.DB, {
        get: (real, name) => {
          if (name === 'prepare') {
            return (query: string) => {
              deletingRows ||= query.startsWith('delete from "videos"');
              return real.prepare(query);
            };
          }
          if (name === 'batch') {
            return async (statements: D1PreparedStatement[]) => {
              if (deletingRows && !google) {
                google = await link(
                  { sub: 'google-video-race', email: 'race@example.com', name: 'Ra Ce' },
                  anonymous,
                );
              }
              return real.batch(statements);
            };
          }
          const value = Reflect.get(real, name);
          return typeof value === 'function' ? value.bind(real) : value;
        },
      }),
    };

    expect((await dropAll(anonymous, linking)).status).toBe(204);
    await midnightCron();
    expect(await env.VIDEOS.head(key)).not.toBeNull();
    expect((await askPlay(google, 'vs33')).status).toBe(200);
  });

  it('deletes a moved take’s file whose row goes while a drain that saw it kept is paused', async () => {
    const both = { sub: 'google-video-paused', email: 'paused@example.com', name: 'Pau Sed' };
    const first = await signIn(both);
    await push(first, [backUp(true), done('vw29', null, ['vs35'])]);
    const own = await upload(first, 'vs35');
    const anonymous = await anonymously();
    await push(anonymous, [
      backUp(true),
      done('vw29', null, ['vs35']),
      done('vw30', null, ['vs36']),
    ]);
    await upload(anonymous, 'vs35');
    const moved = await upload(anonymous, 'vs36');
    const google = await link(both, anonymous);
    let asked = 0;
    const paused = beforeFirst('delete from "video_removals"', async () => {
      asked = (await dropAll(google, r2Down)).status;
    });

    await midnightCron(paused);
    expect(asked).toBe(204);
    expect(await env.VIDEOS.head(moved)).not.toBeNull();
    expect(await queued()).toContain(moved);
    await midnightCron();
    expect(await env.VIDEOS.head(moved)).toBeNull();
    expect(await env.VIDEOS.head(own)).toBeNull();
    expect(await queued()).not.toContain(moved);
  });

  it.each(['queued', 'acknowledged'] as const)(
    'deletes a replacement backup after a paused drain left the old entry %s',
    async (oldEntry) => {
      const { cookie: phone } = await someone();
      await push(phone, [backUp(true), done('vw33', null, ['vs38'])]);
      const old = await upload(phone, 'vs38');
      expect((await dropAll(phone, r2Down)).status).toBe(204);
      const paused = afterRemoving(old, async () => {
        if (oldEntry === 'acknowledged') await midnightCron();
        await push(phone, [backUp(true)]);
        const fresh = await send(phone, 'vs38');
        expect(
          (await call('/videos/vs38/0.mp4', { method: 'PUT', headers: { cookie: phone } }, r2Down))
            .status,
        ).toBe(204);
        expect((await dropAll(phone, r2Down)).status).toBe(204);
        expect(await env.VIDEOS.head(fresh)).not.toBeNull();
      });

      await midnightCron(paused);
      await midnightCron();
      expect(await keysOf(await idOf(phone))).toEqual([]);
    },
  );

  it('deletes a refused take that lands under a key a paused drain already deleted, when that drain acknowledges late', async () => {
    const { cookie: phone } = await someone();
    await push(phone, [backUp(true), done('vw35', null, ['vs40'])]);
    const key = await upload(phone, 'vs40');
    expect((await dropAll(phone, r2Down)).status).toBe(204);
    let refused = 0;
    const paused = afterRemoving(key, async () => {
      await env.VIDEOS.put(key, new Uint8Array(1024));
      refused = (
        await call('/videos/vs40/0.mp4', { method: 'PUT', headers: { cookie: phone } }, r2Down)
      ).status;
    });

    await midnightCron(paused);
    expect(refused).toBe(403);
    expect(await env.VIDEOS.head(key)).not.toBeNull();
    await midnightCron();
    expect(await env.VIDEOS.head(key)).toBeNull();
  });

  it('deletes a late upload that a second delete lists while the first cleanup is paused', async () => {
    const { cookie: phone } = await someone();
    await push(phone, [backUp(true), done('vw33', null, ['vs38'])]);
    const key = await upload(phone, 'vs38');
    expect((await dropAll(phone, r2Down)).status).toBe(204);
    const paused = afterRemoving(key, async () => {
      await env.VIDEOS.put(key, new Uint8Array(1024));
      expect((await dropAll(phone, r2Down)).status).toBe(204);
    });

    await midnightCron(paused);
    expect(await env.VIDEOS.head(key)).not.toBeNull();
    await midnightCron();
    expect(await env.VIDEOS.head(key)).toBeNull();
  });

  it('gives videos moved into a Google account whose earlier Pro ended a fresh 30 days', async () => {
    const lapsed = { sub: 'google-video-lapsed', email: 'lapsed@example.com', name: 'La Psed' };
    const googleId = await idOf(await signIn(lapsed));
    revenuecat.customers.set(googleId, 'none');
    await env.DB.prepare(
      'insert into video_keepers (user_id, checked_at, pro_ended_at) values (?, 0, ?)',
    )
      .bind(googleId, Date.now() - 60 * DAY)
      .run();
    const anonymous = await anonymously();
    await push(anonymous, [backUp(true), done('vw15', null, ['vs19'])]);
    const key = await upload(anonymous, 'vs19');

    const google = await link(lapsed, anonymous);
    await midnightCron();
    expect(await env.VIDEOS.head(key)).not.toBeNull();
    const answer = await me(google);
    if (typeof answer === 'number') throw new Error(`/me answered ${answer}`);
    expect(answer.videosDeleteOn).toBeGreaterThan(Date.now() + 29 * DAY);
    expect(answer.cloudVideos).toBe(1);
  });

  it('keeps the Google account’s 30 days when the anonymous account brings no videos', async () => {
    const waiting = { sub: 'google-video-waiting', email: 'waiting@example.com', name: 'Wai Ting' };
    const googleId = await idOf(await signIn(waiting));
    const ended = Date.now() - 10 * DAY;
    await env.DB.prepare(
      'insert into video_keepers (user_id, checked_at, pro_ended_at) values (?, ?, ?)',
    )
      .bind(googleId, Date.now(), ended)
      .run();

    const google = await link(waiting, await anonymously());
    expect(await me(google)).toMatchObject({ videosDeleteOn: ended + 30 * DAY });
  });

  it('keeps a moved take’s file when the take that could not move is swept with the anonymous account', async () => {
    const both = { sub: 'google-video-both', email: 'both@example.com', name: 'Bo Th' };
    const first = await signIn(both);
    await push(first, [backUp(true), done('vw17', null, ['vs22'])]);
    await upload(first, 'vs22');
    const anonymous = await anonymously();
    await push(anonymous, [
      backUp(true),
      done('vw17', null, ['vs22']),
      done('vw18', null, ['vs23']),
    ]);
    const stuck = await upload(anonymous, 'vs22');
    const moved = await upload(anonymous, 'vs23');

    const google = await link(both, anonymous);
    await midnightCron();
    expect(await env.VIDEOS.head(stuck)).toBeNull();
    expect(await env.VIDEOS.head(moved)).not.toBeNull();
    expect((await askPlay(google, 'vs23')).status).toBe(200);
  });
});
