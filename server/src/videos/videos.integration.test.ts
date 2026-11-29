import { beforeEach, describe, expect, it, vi } from 'vite-plus/test';

import { open } from '../db/db';
import { dropVideos } from './store';

import { backUp, done, push } from '../__fixtures__/outbox';
import {
  anonymously,
  call,
  env,
  idOf,
  link,
  me,
  midnightCron,
  putVideo,
  videoKey,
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
const confirm = (cookie: string, setId: string, take = 0, type = 'mp4', bindings = env) =>
  call(`/videos/${setId}/${take}.${type}`, { method: 'PUT', headers: { cookie } }, bindings);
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

async function linkFor(cookie: string, setId: string, take = 0, type = 'mp4') {
  const answer = await askUpload(cookie, setId, take, type);
  expect(answer.status).toBe(200);
  return (await answer.json<{ url: string }>()).url;
}

async function send(cookie: string, setId: string, take = 0, type = 'mp4') {
  const url = await linkFor(cookie, setId, take, type);
  expect((await putVideo(url)).status).toBe(200);
  return videoKey(url);
}

async function upload(cookie: string, setId: string, take = 0, type = 'mp4') {
  const key = await send(cookie, setId, take, type);
  expect((await confirm(cookie, setId, take, type)).status).toBe(204);
  return key;
}

const keysOf = async (userId: string) =>
  (await env.VIDEOS.list({ prefix: `videos/${userId}/` })).objects.map((o) => o.key);

const r2Down = withBucket({
  async delete() {
    throw new Error('R2 is down');
  },
});

const fenceThrough = (key: string) =>
  env.DB.prepare('update video_sweep set cutoff = max(cutoff, ?)')
    .bind(Number(key.split('/').at(-1)?.split('-')[0]))
    .run();

beforeEach(async () => {
  await env.DB.prepare(
    "update video_sweep set cutoff = 0, objects_after = '', uploads_after = ''",
  ).run();
});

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
    expect(signed.pathname).toMatch(
      new RegExp(`^/${env.VIDEOS_BUCKET_NAME}/videos/${you}/vs1/2/.*\\.mp4$`),
    );
    expect(signed.searchParams.get('partNumber')).toBe('1');
    expect(signed.searchParams.get('X-Amz-Expires')).toBe('3600');
    expect(signed.searchParams.get('X-Amz-Signature')).toMatch(/^[0-9a-f]{64}$/);
    expect(signed.searchParams.get('X-Amz-SignedHeaders')).toBe('content-length;host');

    expect((await confirm(phone, 'vs1', 2)).status).toBe(503);
    const first = await upload(phone, 'vs1', 2);
    const second = await upload(phone, 'vs2', 0, 'mov');
    expect(await keysOf(you)).toEqual([first, second]);
    expect(await pulled(phone)).toEqual([
      { id: 'vs1:2', setId: 'vs1', take: 2, type: 'mp4' },
      { id: 'vs2:0', setId: 'vs2', take: 0, type: 'mov' },
    ]);
    expect(await me(phone)).toMatchObject({ cloudVideos: 2 });

    expect((await askUpload(phone, 'vs1', -1)).status).toBe(400);
    expect((await askUpload(phone, 'vs1', 0, 'avi')).status).toBe(400);
    expect((await askUpload(phone, 'a/b')).status).toBe(404);
  });

  it('refuses a take over 300 MiB when issuing the link or confirming bytes', async () => {
    const { cookie: phone } = await someone();
    await push(phone, [backUp(true), done('vw30', null, ['vs30'])]);
    expect((await askUpload(phone, 'vs30', 0, 'mp4', 300 * 1024 ** 2 + 1)).status).toBe(413);
    const key = videoKey(await linkFor(phone, 'vs30'));
    await env.VIDEOS.put(key, new Uint8Array(8));
    const huge = withBucket({
      async list(options) {
        const result = await env.VIDEOS.list(options);
        return {
          ...result,
          objects: result.objects.map(
            (object) =>
              new Proxy(object, {
                get: (real, name) =>
                  name === 'size' ? 300 * 1024 ** 2 + 1 : Reflect.get(real, name),
              }),
          ),
        };
      },
    });
    expect((await confirm(phone, 'vs30', 0, 'mp4', huge)).status).toBe(413);
    expect(await me(phone)).toMatchObject({ cloudVideos: 0 });
  });

  it('keeps one file per take when a take is sent again as the other type', async () => {
    const { cookie: phone, id: you } = await someone();
    await push(phone, [backUp(true), done('vw9', null, ['vs11'])]);
    const old = await upload(phone, 'vs11');
    const replacement = await upload(phone, 'vs11', 0, 'mov');
    await fenceThrough(old);
    await midnightCron();

    expect(await keysOf(you)).toEqual([replacement]);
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

    expect((await dropAll(phone, r2Down)).status).toBe(204);
    expect(await keysOf(you)).toHaveLength(2);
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
  it('deletes a deleted account’s files on the next run when R2 failed to delete them', async () => {
    const { cookie: phone, id: you } = await someone();
    await push(phone, [backUp(true), done('vw21', null, ['vs26'])]);
    await upload(phone, 'vs26');
    await call('/account', { method: 'DELETE', headers: { cookie: phone } });

    await expect(midnightCron(r2Down)).rejects.toThrow();
    expect(await keysOf(you)).toHaveLength(1);
    await midnightCron();
    expect(await keysOf(you)).toEqual([]);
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
    expect((await askPlay(google, 'vs10')).status).toBe(404);
    await midnightCron();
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
    await fenceThrough(old);
    await midnightCron();
    expect(await env.VIDEOS.head(old)).toBeNull();
    expect((await askPlay(google, 'vs32', 0, 'mov')).status).toBe(200);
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

  it('keeps moved clips when a Pro purge resumes after the merge resets the grace period', async () => {
    const person = {
      sub: 'google-grace-race',
      email: 'grace-race@example.com',
      name: 'Grace Race',
    };
    const google = await signIn(person);
    const googleId = await idOf(google);
    await push(google, [backUp(true), done('expired-google', null, ['expired-google'])]);
    await upload(google, 'expired-google');
    await env.DB.prepare('delete from pro_until where user_id = ?').bind(googleId).run();
    await proEnded(googleId, Date.now() - 60 * DAY);
    revenuecat.customers.set(googleId, 'none');

    const anonymous = await anonymously();
    await push(anonymous, [backUp(true), done('merge-grace', null, ['recently-merged'])]);
    const key = await upload(anonymous, 'recently-merged');

    let linked: string | undefined;
    const DB = new Proxy(env.DB, {
      get(real, name) {
        if (name !== 'prepare') return Reflect.get(real, name);
        return (sql: string) => {
          const statement = real.prepare(sql);
          if (
            !sql.startsWith('update "video_keepers"') ||
            !sql.includes('returning "pro_ended_at"')
          ) {
            return statement;
          }
          return new Proxy(statement, {
            get(prepared, method) {
              if (method !== 'bind') return Reflect.get(prepared, method);
              return (...params: unknown[]) => {
                const bound = prepared.bind(...params);
                return new Proxy(bound, {
                  get(boundStatement, operation) {
                    if (operation !== 'raw') return Reflect.get(boundStatement, operation);
                    return async () => {
                      const result = await boundStatement.raw();
                      linked = await link(person, anonymous);
                      expect(await me(linked)).toMatchObject({
                        cloudVideos: 2,
                        videosDeleteOn: null,
                      });
                      return result;
                    };
                  },
                });
              };
            },
          });
        };
      },
    });
    await midnightCron({ ...env, DB });
    expect(linked).toBeDefined();
    expect(await me(linked ?? google)).toMatchObject({ cloudVideos: 2 });
    expect((await askPlay(linked ?? google, 'recently-merged')).status).toBe(200);
    expect(await env.VIDEOS.head(key)).not.toBeNull();
  });

  it('keeps a new backup moved by an old Worker after a Pro purge read the old deadline', async () => {
    const { cookie: phone, id } = await someone();
    const anonymous = await anonymously();
    const anonId = await idOf(anonymous);
    await push(anonymous, [backUp(true), done('overlap-merge', null, ['old-link'])]);
    const key = await upload(anonymous, 'old-link');
    const checked = Date.now();
    await env.DB.batch([
      env.DB.prepare(
        'insert into video_keepers (user_id, checked_at, pro_ended_at) values (?, ?, ?)',
      ).bind(id, checked, checked - 60 * DAY),
      env.DB.prepare('update videos set user_id = ? where user_id = ?').bind(id, anonId),
      env.DB.prepare(
        'update video_keepers set pro_ended_at = null where user_id = ? and exists (select 1 from videos where user_id = ? and key >= ? and key < ?)',
      ).bind(id, id, `videos/${anonId}/`, `videos/${anonId}0`),
    ]);

    await dropVideos(open(env), id, checked);
    await midnightCron();
    expect((await askPlay(phone, 'old-link')).status).toBe(200);
    expect(await env.VIDEOS.head(key)).not.toBeNull();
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

describe('videos: reconciliation', () => {
  it('backs up complete bytes once per URL and asks a bare confirmation to retry', async () => {
    const { cookie: phone } = await someone();
    await push(phone, [backUp(true), done('multipart', null, ['immutable'])]);
    const url = await linkFor(phone, 'immutable');
    const bytes = new Uint8Array(1024).fill(4);
    expect((await putVideo(url, bytes)).status).toBe(200);
    expect((await confirm(phone, 'immutable')).status).toBe(204);
    const cursor = await cursorOf(phone);

    expect((await putVideo(url, new Uint8Array(1024).fill(7))).status).toBe(404);
    expect((await confirm(phone, 'immutable')).status).toBe(503);
    expect(await pulled(phone, 'video', cursor)).toEqual([]);
    const playback = await askPlay(phone, 'immutable');
    expect(new Uint8Array(await playback.arrayBuffer())).toEqual(bytes);
  });

  it('discovers a completed upload after confirmation stopped before publishing it', async () => {
    const { cookie: phone } = await someone();
    await push(phone, [backUp(true), done('recover-complete', null, ['complete'])]);
    const key = await send(phone, 'complete');
    const lost = withBucket({
      async head() {
        throw new Error('completion verification interrupted');
      },
    });

    expect((await confirm(phone, 'complete', 0, 'mp4', lost)).status).toBe(500);
    expect(await env.VIDEOS.head(key)).not.toBeNull();
    expect(await pulled(phone)).toEqual([]);
    expect((await confirm(phone, 'complete')).status).toBe(204);
    expect((await askPlay(phone, 'complete')).status).toBe(200);
  });

  it('cannot publish a completed object collected by a sweep while confirmation is paused', async () => {
    const { cookie: phone } = await someone();
    await push(phone, [backUp(true), done('fence-race', null, ['fence'])]);
    const key = await send(phone, 'fence');
    const waiting = withBucket({
      async head(objectKey) {
        const completed = await env.VIDEOS.head(objectKey);
        expect(completed?.key).toBe(key);
        await fenceThrough(key);
        await midnightCron();
        expect(await env.VIDEOS.head(objectKey)).toBeNull();
        return completed;
      },
    });

    expect((await confirm(phone, 'fence', 0, 'mp4', waiting)).status).toBe(503);
    expect(await pulled(phone)).toEqual([]);
    expect((await askPlay(phone, 'fence')).status).toBe(404);
  });

  it('keeps a re-upload when the sweep already chose the deleted take’s old key', async () => {
    const { cookie: phone } = await someone();
    await push(phone, [backUp(true), done('new-key', null, ['reupload'])]);
    const old = await upload(phone, 'reupload');
    expect((await dropAll(phone)).status).toBe(204);
    let replacement: string | undefined;
    const waiting = withBucket({
      async delete(keys) {
        if (!replacement && Array.isArray(keys) && keys.includes(old)) {
          await push(phone, [backUp(true)]);
          replacement = await upload(phone, 'reupload');
        }
        await env.VIDEOS.delete(keys);
      },
    });

    await midnightCron(waiting);
    expect(replacement).toBeDefined();
    expect(replacement).not.toBe(old);
    expect(await env.VIDEOS.head(old)).toBeNull();
    expect(await env.VIDEOS.head(replacement ?? '')).not.toBeNull();
    expect((await askPlay(phone, 'reupload')).status).toBe(200);
  });

  it('rejects a confirmation that finished R2 before delete and D1 after re-enable', async () => {
    const { cookie: phone } = await someone();
    await push(phone, [backUp(true), done('generation-race', null, ['generation'])]);
    const key = await send(phone, 'generation');
    const waiting = withBucket({
      async head(objectKey) {
        const found = await env.VIDEOS.head(objectKey);
        expect((await dropAll(phone)).status).toBe(204);
        await push(phone, [backUp(true)]);
        return found;
      },
    });

    expect((await confirm(phone, 'generation', 0, 'mp4', waiting)).status).toBe(503);
    expect(await pulled(phone)).toEqual([]);
    await midnightCron();
    expect(await env.VIDEOS.head(key)).toBeNull();
    await upload(phone, 'generation');
    expect((await askPlay(phone, 'generation')).status).toBe(200);
  });

  it('keeps a newer replacement when an older confirmation resumes', async () => {
    const { cookie: phone } = await someone();
    await push(phone, [backUp(true), done('newer-replacement', null, ['replacement'])]);
    const old = await send(phone, 'replacement');
    let newer: string | undefined;
    const waiting = withBucket({
      async head(key) {
        const found = await env.VIDEOS.head(key);
        newer = await upload(phone, 'replacement', 0, 'mov');
        return found;
      },
    });

    expect((await confirm(phone, 'replacement', 0, 'mp4', waiting)).status).toBe(503);
    expect(await pulled(phone)).toEqual([
      { id: 'replacement:0', setId: 'replacement', take: 0, type: 'mov' },
    ]);
    await fenceThrough(old);
    await midnightCron();
    expect(await env.VIDEOS.head(old)).toBeNull();
    expect(await env.VIDEOS.head(newer ?? '')).not.toBeNull();
  });

  it('aborts an expired part that was never confirmed while backup is still on', async () => {
    const { cookie: phone } = await someone();
    await push(phone, [backUp(true), done('expired-part', null, ['expired'])]);
    const url = await linkFor(phone, 'expired');
    expect((await putVideo(url)).status).toBe(200);
    await fenceThrough(videoKey(url));

    expect((await confirm(phone, 'expired')).status).toBe(503);
    await midnightCron();
    expect((await putVideo(url)).status).toBe(404);
    expect(await me(phone)).toMatchObject({ cloudVideos: 0 });
  });

  it('aborts an upload that finished sending after its generation was deleted', async () => {
    const { cookie: phone } = await someone();
    await push(phone, [backUp(true), done('late-upload', null, ['late'])]);
    const url = await linkFor(phone, 'late');
    expect((await dropAll(phone)).status).toBe(204);
    await push(phone, [backUp(true)]);
    expect((await putVideo(url)).status).toBe(200);
    expect((await confirm(phone, 'late')).status).toBe(503);

    const fresh = await upload(phone, 'late');
    await midnightCron();
    expect((await putVideo(url)).status).toBe(404);
    expect(await env.VIDEOS.head(videoKey(url))).toBeNull();
    expect(await env.VIDEOS.head(fresh)).not.toBeNull();
  });

  it('continues paginated cleanup after a crash and revisits new keys behind its checkpoint', async () => {
    const prefix = 'videos/orphaned/';
    const keys = Array.from({ length: 7 }, (_, i) => prefix + (i + 1) + '.mp4');
    await Promise.all(keys.map((key) => env.VIDEOS.put(key, 'orphan')));
    const single = (options?: R2ListOptions) => env.VIDEOS.list({ ...options, prefix, limit: 1 });
    const smallPages = withBucket({ list: single });
    await midnightCron(smallPages);
    expect((await env.VIDEOS.list({ prefix })).objects.map(({ key }) => key)).toEqual(
      keys.slice(5),
    );

    const late = prefix + '0.mp4';
    await env.VIDEOS.put(late, 'late orphan');
    const paused = withBucket({
      async list() {
        throw new Error('worker stopped before the next page');
      },
    });
    await expect(midnightCron(paused)).rejects.toThrow();
    await midnightCron(smallPages);
    expect((await env.VIDEOS.list({ prefix })).objects.map(({ key }) => key)).toEqual([late]);
    await midnightCron(smallPages);
    expect((await env.VIDEOS.list({ prefix })).objects).toEqual([]);
  });

  it('orders replacements when both links are issued at the same clock time', async () => {
    const { cookie: phone } = await someone();
    await push(phone, [backUp(true), done('tie', null, ['same-time'])]);
    const now = Date.now();
    const sendAt = async (id: ReturnType<typeof crypto.randomUUID>, bytes: string) => {
      const clock = vi.spyOn(Date, 'now').mockReturnValue(now);
      const random = vi.spyOn(crypto, 'randomUUID').mockReturnValue(id);
      let url: string;
      try {
        const answer = await askUpload(phone, 'same-time', 0, 'mp4', bytes.length);
        expect(answer.status).toBe(200);
        url = (await answer.json<{ url: string }>()).url;
      } finally {
        clock.mockRestore();
        random.mockRestore();
      }
      expect((await putVideo(url, new Uint8Array(new TextEncoder().encode(bytes)))).status).toBe(
        200,
      );
      expect((await confirm(phone, 'same-time')).status).toBe(204);
    };

    await sendAt('ffffffff-ffff-4fff-bfff-ffffffffffff', 'first bytes');
    await sendAt('00000000-0000-4000-8000-000000000000', 'second bytes');
    expect(await (await askPlay(phone, 'same-time')).text()).toBe('second bytes');
  });

  it('asks for a new upload when a same-type replacement has been retired', async () => {
    const { cookie: phone } = await someone();
    await push(phone, [backUp(true), done('retired-replacement', null, ['retired'])]);
    const original = await upload(phone, 'retired');
    const url = await linkFor(phone, 'retired');
    expect((await putVideo(url, new Uint8Array(1024).fill(71))).status).toBe(200);
    await fenceThrough(videoKey(url));
    await midnightCron();

    expect((await putVideo(url)).status).toBe(404);
    expect((await confirm(phone, 'retired')).status).toBe(503);
    expect(await env.VIDEOS.head(original)).not.toBeNull();
    expect(await env.VIDEOS.head(videoKey(url))).toBeNull();
    const fresh = await linkFor(phone, 'retired');
    expect((await putVideo(fresh, new Uint8Array(1024).fill(71))).status).toBe(200);
    expect((await confirm(phone, 'retired')).status).toBe(204);
    expect(new Uint8Array(await (await askPlay(phone, 'retired')).arrayBuffer())[0]).toBe(71);
  });

  it('asks for a new upload when the newest link has no bytes and an earlier link has bytes', async () => {
    const { cookie: phone } = await someone();
    await push(phone, [backUp(true), done('parallel-links', null, ['parallel'])]);
    const earlier = await send(phone, 'parallel');
    const newest = await linkFor(phone, 'parallel');

    expect((await confirm(phone, 'parallel')).status).toBe(503);
    expect(await pulled(phone)).toEqual([]);
    expect((await putVideo(newest, new Uint8Array(1024).fill(72))).status).toBe(200);
    expect((await confirm(phone, 'parallel')).status).toBe(204);
    expect(await env.VIDEOS.head(earlier)).toBeNull();
    expect(new Uint8Array(await (await askPlay(phone, 'parallel')).arrayBuffer())[0]).toBe(72);
  });

  it('blocks an old confirmation and sweeps a late legacy PUT without touching the new backup', async () => {
    const { cookie: phone, id } = await someone();
    await push(phone, [backUp(true), done('late-legacy', null, ['legacy'])]);
    const legacy = `videos/${id}/legacy-0.mp4`;
    await env.VIDEOS.put(legacy, 'old bytes');
    const kept = await upload(phone, 'legacy');
    const legacyConfirm = env.DB.batch([
      env.DB.prepare(
        "insert or replace into video_removals (key) select key from videos where user_id = ? and set_id = 'legacy' and take = 0 and key <> ?",
      ).bind(id, legacy),
      env.DB.prepare(
        "insert into videos (user_id, set_id, take, type, key) values (?, 'legacy', 0, 'mp4', ?) on conflict (user_id, set_id, take) do update set key = excluded.key",
      ).bind(id, legacy),
    ]);
    await expect(legacyConfirm).rejects.toThrow('no such table: video_removals');

    await midnightCron();
    await env.VIDEOS.put(legacy, 'late PUT');
    expect((await confirm(phone, 'legacy')).status).toBe(503);
    await midnightCron();
    expect(await env.VIDEOS.head(legacy)).toBeNull();
    expect(await env.VIDEOS.head(kept)).not.toBeNull();
    expect((await askPlay(phone, 'legacy')).status).toBe(200);
  });
});
