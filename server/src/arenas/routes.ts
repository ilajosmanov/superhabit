import * as Sentry from '@sentry/cloudflare';
import { zValidator } from '@hono/zod-validator';
import { Hono, type Context } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { z } from 'zod';

import {
  leaving,
  newArena,
  PHONE_DATE,
  phoneDate,
  seen,
  STATUS,
  type Refusal,
} from '@/arenas/contract';
import type { Day } from '@/lib/day';

import { accountLimit, readerLimit } from '../auth/account-limit';
import { maybeSignedIn, notAnonymous, signedIn } from '../auth/signed-in';
import type { ReaderRoute, Route, SignedInRoute } from '../env';
import { isPro } from '../pro/pro';
import { INVITE_PAGE_POLICY, InvitePage } from './invite-page';
import {
  cancel,
  detail,
  history,
  invite,
  isMember,
  join,
  leave,
  markSeen,
  overview,
  publicList,
  publish,
  type Refused,
} from './store';

export const phoneToday = (c: Context) => phoneDate(c.req.header(PHONE_DATE), Date.now());

const KB = 1024;
const small = bodyLimit({ maxSize: 4 * KB, onError: (c) => c.json({ error: 'over 4 KB' }, 413) });
const json = <T extends z.ZodType>(schema: T) =>
  zValidator('json', schema, (result, c) => {
    if (!result.success) return c.json({ error: z.prettifyError(result.error) }, 400);
  });

export const refusing = (c: Context, body: Refused) =>
  body.problem === 'deleting'
    ? c.json({ error: 'this account is being deleted' }, 401)
    : c.json(body, STATUS[body.problem]);
const CLOCK: Refusal = { problem: 'clock' };
const GONE: Refusal = { problem: 'gone' };

const readerOf = (c: Context<SignedInRoute>) => ({
  userId: c.var.userId,
  anonymous: c.var.anonymous,
});

const detailed = async (c: Context<SignedInRoute>, id: string, today: Day | null) => {
  const found = today && (await detail(c.var.db, readerOf(c), id, today, Date.now()));
  return found ? c.json(found) : refusing(c, today ? GONE : CLOCK);
};

export const arenaReadRoutes = new Hono<ReaderRoute>()
  .use('/arenas/public', maybeSignedIn, readerLimit)
  .use('/arenas/invite/:code', maybeSignedIn, readerLimit)
  .get('/arenas/public', async (c) => {
    const today = phoneToday(c);
    if (!today) return refusing(c, CLOCK);
    return c.json(await publicList(c.var.db, c.var.reader, today));
  })
  .get('/arenas/invite/:code', async (c) => {
    const found = await invite(
      c.var.db,
      c.var.reader,
      c.req.param('code'),
      phoneToday(c),
      Date.now(),
    );
    return 'shown' in found ? c.json(found.shown) : refusing(c, found);
  });

export const arenaRoutes = new Hono<SignedInRoute>()
  .use('/arenas/*', signedIn, accountLimit)
  .get('/arenas', async (c) => {
    const today = phoneToday(c);
    if (!today) return refusing(c, CLOCK);
    return c.json(await overview(c.var.db, readerOf(c), today, Date.now()));
  })
  .get('/arenas/history', async (c) => c.json(await history(c.var.db, c.var.userId, Date.now())))
  .post('/arenas/results/seen', small, json(seen), async (c) => {
    await markSeen(c.var.db, c.var.userId, c.req.valid('json').ids);
    return c.body(null, 204);
  })
  .post('/arenas/invite/:code/join', notAnonymous, async (c) => {
    const { db, userId } = c.var;
    const today = phoneToday(c);
    const joined = await join(db, userId, c.req.param('code'), today, Date.now());
    return 'problem' in joined ? refusing(c, joined) : detailed(c, joined.id, today);
  })
  .post(
    '/arenas',
    notAnonymous,
    bodyLimit({ maxSize: 128 * KB, onError: (c) => c.json({ error: 'over 128 KB' }, 413) }),
    json(
      newArena.refine((arena) => JSON.stringify(arena.plan).length <= 64 * KB, 'plan over 64 KB'),
    ),
    async (c) => {
      const { db, userId } = c.var;
      const today = phoneToday(c);
      const published = await publish(db, userId, c.req.valid('json'), today, Date.now(), () =>
        isPro(c.env, db, userId).catch((error: unknown) => {
          Sentry.captureException(error);
          return true;
        }),
      );
      return 'problem' in published ? refusing(c, published) : detailed(c, published.id, today);
    },
  )
  .get('/arenas/:id', async (c) => {
    const { db, userId } = c.var;
    const id = c.req.param('id');
    const today = phoneToday(c);
    if (today || (await isMember(db, id, userId))) return detailed(c, id, today);
    return refusing(c, GONE);
  })
  .post('/arenas/:id/leave', small, json(leaving), async (c) => {
    const { db, userId } = c.var;
    const { refund } = c.req.valid('json');
    const left = await leave(db, userId, c.req.param('id'), phoneToday(c), Date.now(), refund);
    return left === 'left' ? c.body(null, 204) : refusing(c, left);
  })
  .post('/arenas/:id/cancel', async (c) => {
    const { db, userId } = c.var;
    const done = await cancel(db, userId, c.req.param('id'), phoneToday(c), Date.now());
    return done === 'cancelled' ? c.body(null, 204) : refusing(c, done);
  });

export const arenaPageRoutes = new Hono<Route>().get('/a/:code', (c) => {
  c.header('content-security-policy', INVITE_PAGE_POLICY);
  return c.html(InvitePage({ code: c.req.param('code') }));
});
