import * as Sentry from '@sentry/cloudflare';
import { zValidator } from '@hono/zod-validator';
import { Hono, type Context } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { z } from 'zod';

import { addDays, daysBetween } from '@/lib/day';

import { accountLimit } from '../auth/account-limit';
import { signedIn } from '../auth/signed-in';
import { invitePageLimit } from '../auth/sign-in-limit';
import { open } from '../db/db';
import type { Route, SignedInRoute } from '../env';
import { isPro } from '../pro/pro';
import { INVITE_PAGE_POLICY, InvitePage } from './invite-page';
import { arenaPlan } from './judge';
import {
  arenaNamed,
  cancel,
  DAYS,
  detail,
  history,
  invite,
  join,
  LEAD_DAYS,
  leave,
  markSeen,
  MAX_SIZE,
  MAX_STAKE,
  MIN_STAKE,
  overview,
  publish,
} from './store';

export const localToday = (c: Context) => {
  const zone = c.req.raw.cf?.timezone;
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: typeof zone === 'string' ? zone : 'UTC',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
};

const KB = 1024;
const small = bodyLimit({ maxSize: 4 * KB, onError: (c) => c.json({ error: 'over 4 KB' }, 413) });

const publishing = z
  .object({
    name: z.string().trim().min(1).max(100),
    plan: z.json().refine((plan) => JSON.stringify(plan).length <= 64 * KB),
    dailyTotal: z.literal(false),
    days: z
      .int()
      .refine((days) => DAYS.includes(days))
      .nullable(),
    startsOn: z.iso.date(),
    stake: z.int().min(MIN_STAKE).max(MAX_STAKE),
    size: z.int().min(2).max(MAX_SIZE),
  })
  .refine((input) => {
    const plan = arenaPlan(input);
    return plan !== null && !plan.schedule;
  }, 'plan must be a daily challenge valid for those days');

const ids = z.object({ ids: z.array(z.string().max(64)).max(100) });

const refused = (c: Context, { problem }: { problem?: string }) =>
  problem === 'deleting'
    ? c.json({ error: 'this account is being deleted' }, 401)
    : c.json({ problem }, 409);

export const arenaRoutes = new Hono<SignedInRoute>()
  .use('/arenas/*', signedIn, accountLimit)
  .get('/arenas', async (c) =>
    c.json(await overview(c.var.db, c.var.userId, localToday(c), Date.now())),
  )
  .get('/arenas/history', async (c) => c.json(await history(c.var.db, c.var.userId, Date.now())))
  .post(
    '/arenas/results/seen',
    small,
    zValidator('json', ids, (result, c) => {
      if (!result.success) return c.json({ error: 'expected { ids }' }, 400);
    }),
    async (c) => {
      await markSeen(c.var.db, c.var.userId, c.req.valid('json').ids);
      return c.body(null, 204);
    },
  )
  .get('/arenas/invite/:code', async (c) => {
    const found = await invite(
      c.var.db,
      c.var.userId,
      c.req.param('code'),
      localToday(c),
      Date.now(),
    );
    return found ? c.json(found) : c.json({ error: 'no such arena' }, 404);
  })
  .post('/arenas/invite/:code/join', async (c) => {
    const today = localToday(c);
    const now = Date.now();
    const joined = await join(c.var.db, c.var.userId, c.req.param('code'), today, now);
    if (!joined) return c.json({ error: 'no such arena' }, 404);
    if ('problem' in joined) return refused(c, joined);
    return c.json(await detail(c.var.db, c.var.userId, joined.id, today, now));
  })
  .post(
    '/arenas',
    bodyLimit({ maxSize: 128 * KB, onError: (c) => c.json({ error: 'over 128 KB' }, 413) }),
    zValidator('json', publishing, (result, c) => {
      if (!result.success) return c.json({ error: z.prettifyError(result.error) }, 400);
    }),
    async (c) => {
      const input = c.req.valid('json');
      const today = localToday(c);
      const ahead = daysBetween(today, input.startsOn);
      if (ahead < 0 || ahead > LEAD_DAYS) {
        return c.json(
          { error: `startsOn must be from ${today} to ${addDays(today, LEAD_DAYS)}` },
          400,
        );
      }
      const { db, userId } = c.var;
      const published = await publish(db, userId, input, today, Date.now(), () =>
        isPro(c.env, db, userId).catch((error: unknown) => {
          Sentry.captureException(error);
          return true;
        }),
      );
      if ('problem' in published) return refused(c, published);
      return c.json(await detail(db, userId, published.id, today, Date.now()));
    },
  )
  .get('/arenas/:id', async (c) => {
    const found = await detail(
      c.var.db,
      c.var.userId,
      c.req.param('id'),
      localToday(c),
      Date.now(),
    );
    return found ? c.json(found) : c.json({ error: 'no such arena' }, 404);
  })
  .post('/arenas/:id/leave', async (c) => {
    const left = await leave(c.var.db, c.var.userId, c.req.param('id'), localToday(c), Date.now());
    if (left === 'missing') return c.json({ error: 'no such arena' }, 404);
    if (left === 'over') return c.json({ error: 'the arena is past its last day' }, 409);
    return c.body(null, 204);
  })
  .post('/arenas/:id/cancel', async (c) => {
    const done = await cancel(c.var.db, c.var.userId, c.req.param('id'), localToday(c), Date.now());
    if (done === 'missing') return c.json({ error: 'no such arena' }, 404);
    if (done === 'notOrganizer') return c.json({ error: 'only the organizer cancels' }, 403);
    if (done === 'started') return c.json({ problem: 'started' }, 409);
    return c.body(null, 204);
  });

export const arenaPageRoutes = new Hono<Route>().get('/a/:code', invitePageLimit, async (c) => {
  const code = c.req.param('code');
  const name = await arenaNamed(open(c.env), code);
  c.header('content-security-policy', INVITE_PAGE_POLICY);
  return c.html(InvitePage({ code, name }), name ? 200 : 404);
});
