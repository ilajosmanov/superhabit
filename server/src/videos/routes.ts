import * as Sentry from '@sentry/cloudflare';
import { zValidator } from '@hono/zod-validator';
import { type Context, Hono } from 'hono';
import { z } from 'zod';

import { accountLimit } from '../auth/account-limit';
import { signedIn } from '../auth/signed-in';
import type { SignedInRoute } from '../env';
import { isPro } from '../pro/pro';
import {
  dropVideos,
  findVideo,
  keepVideo,
  MAX_VIDEO_BYTES,
  removeQueued,
  uploadLink,
} from './store';

const FILE = /^(\d{1,3})\.(mp4|mov)$/;

const fileParams = zValidator(
  'param',
  z
    .object({ setId: z.string().regex(/^[\w-]{1,64}$/), file: z.string().regex(FILE) })
    .transform(({ setId, file }) => {
      const [, take = '', type = ''] = FILE.exec(file) ?? [];
      return { setId, take: Number(take), type: type === 'mov' ? 'mov' : 'mp4' } as const;
    }),
  (result, c) => {
    if (!result.success) return c.json({ error: 'not a set id and <take>.<mp4|mov>' }, 400);
  },
);

const sizeQuery = zValidator(
  'query',
  z.object({ size: z.coerce.number().int().positive() }),
  (result, c) => {
    if (!result.success) return c.json({ error: 'size: the file size in bytes' }, 400);
  },
);

const RANGE = /^bytes=(\d*)-(\d*)$/i;

function spanOf(range: string | undefined, size: number) {
  const [, from = '', to = ''] = RANGE.exec(range ?? '') ?? [];
  if (from === '' && to === '') return null;
  const start = from === '' ? Math.max(0, size - Number(to)) : Number(from);
  const end = from === '' || to === '' ? size - 1 : Math.min(Number(to), size - 1);
  if (from !== '' && to !== '' && Number(to) < start) return null;
  return start <= end ? { start, end } : 'unsatisfiable';
}

const pro = (c: Context<SignedInRoute>) =>
  isPro(c.env, c.var.db, c.var.userId).catch((error: unknown) => {
    Sentry.captureException(error);
    return true;
  });

const removeNow = (c: Context<SignedInRoute>) =>
  removeQueued(c.var.db, c.env.VIDEOS).catch((error: unknown) => {
    Sentry.captureException(error);
  });

export const videoRoutes = new Hono<SignedInRoute>()
  .post('/videos/:setId/:file/upload', signedIn, accountLimit, fileParams, sizeQuery, async (c) => {
    const { size } = c.req.valid('query');
    if (size > MAX_VIDEO_BYTES) return c.json({ error: 'video over 300 MB' }, 413);
    if (!(await pro(c))) return c.json({ error: 'backing up videos needs Pro' }, 402);
    const link = await uploadLink(
      c.var.db,
      c.env,
      { userId: c.var.userId, ...c.req.valid('param') },
      size,
    );
    if (link === 'backupOff') return c.json({ error: 'video backup is off' }, 403);
    if (link === 'notSynced') return c.json({ error: "its workout hasn't synced" }, 409);
    return c.json(link);
  })
  .put('/videos/:setId/:file', signedIn, accountLimit, fileParams, async (c) => {
    const take = { userId: c.var.userId, ...c.req.valid('param') };
    const kept = await keepVideo(c.var.db, c.env.VIDEOS, take, await pro(c));
    if (kept === 'missing') return c.json({ error: 'nothing uploaded for this take' }, 409);
    await removeNow(c);
    if (kept === 'newLink') return c.json({ error: 'request a new video upload link' }, 503);
    if (kept === 'notPro') return c.json({ error: 'backing up videos needs Pro' }, 402);
    if (kept === 'tooBig') return c.json({ error: 'video over 300 MB' }, 413);
    if (kept === 'backupOff') return c.json({ error: 'video backup is off' }, 403);
    return c.body(null, 204);
  })
  .get('/videos/:setId/:file', signedIn, fileParams, async (c) => {
    const { setId, take } = c.req.valid('param');
    const found = await findVideo(c.var.db, c.env.VIDEOS, { userId: c.var.userId, setId, take });
    if (!found) return c.json({ error: 'no such video' }, 404);
    const headers = new Headers({
      'accept-ranges': 'bytes',
      'content-type': found.key.endsWith('.mov') ? 'video/quicktime' : 'video/mp4',
      etag: found.httpEtag,
    });
    const span = spanOf(c.req.header('range'), found.size);
    if (span === 'unsatisfiable') {
      headers.set('content-range', `bytes */${found.size}`);
      return new Response(null, { status: 416, headers });
    }
    const length = span ? span.end - span.start + 1 : found.size;
    const video = await c.env.VIDEOS.get(
      found.key,
      span ? { range: { offset: span.start, length } } : {},
    );
    if (!video) return c.json({ error: 'no such video' }, 404);
    headers.set('content-length', String(length));
    if (!span) return new Response(video.body, { headers });
    headers.set('content-range', `bytes ${span.start}-${span.end}/${found.size}`);
    return new Response(video.body, { status: 206, headers });
  })
  .delete('/videos', signedIn, accountLimit, async (c) => {
    await dropVideos(c.var.db, c.env.VIDEOS, c.var.userId, 'asked');
    await removeNow(c);
    return c.body(null, 204);
  });
