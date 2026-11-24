import * as Sentry from '@sentry/cloudflare';
import { Hono, type Context } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { bodyLimit } from 'hono/body-limit';
import { z } from 'zod';

import { accountLimit } from '../auth/account-limit';
import { signedIn } from '../auth/signed-in';
import type { SignedInRoute } from '../env';
import { isPro } from '../pro/pro';
import { history, latestReport, month, next, review, storedReport, utcToday } from './store';
import { MIN_TRAINED_DAYS } from '@/coach/month';
import { profileSchema } from '@/coach/profile';
import { daysBetween } from '@/lib/day';

const pro = (c: Context<SignedInRoute>) =>
  isPro(c.env, c.var.db, c.var.userId).catch((error: unknown) => {
    Sentry.captureException(error);
    return true;
  });

const NEEDS_PRO = { error: 'the coach needs Pro' };

const SMALL = bodyLimit({ maxSize: 4096, onError: (c) => c.json({ error: 'over 4 KB' }, 413) });

const phoneDay = z.iso
  .date()
  .refine((day) => Math.abs(daysBetween(utcToday(), day)) <= 1, 'not within a day of UTC');

const today = <T extends 'json' | 'query'>(target: T) =>
  zValidator(target, z.object({ today: phoneDay }), (result, c) => {
    if (!result.success)
      return c.json({ error: 'expected { today } with today within a day of UTC' }, 400);
  });

const tooFewDays = (c: Context<SignedInRoute>, trainedDays: number) =>
  c.json(
    { error: 'the coach needs more training days', trainedDays, needed: MIN_TRAINED_DAYS },
    409,
  );

export const coachRoutes = new Hono<SignedInRoute>()
  .get('/coach/month', signedIn, accountLimit, today('query'), async (c) => {
    const counted = await month(c.var.db, c.var.userId, c.req.valid('query').today);
    return counted.kind === 'month' ? c.json(counted.month) : tooFewDays(c, counted.trainedDays);
  })
  .get('/coach/history', signedIn, accountLimit, async (c) => {
    if (!(await pro(c))) return c.json(NEEDS_PRO, 402);
    return c.json(await history(c.var.db, c.var.userId));
  })
  .get('/coach/review', signedIn, accountLimit, async (c) => {
    if (!(await pro(c))) return c.json(NEEDS_PRO, 402);
    const report = await latestReport(c.var.db, c.var.userId);
    return report ? c.json(report) : c.body(null, 204);
  })
  .get('/coach/review/:id', signedIn, accountLimit, async (c) => {
    if (!(await pro(c))) return c.json(NEEDS_PRO, 402);
    const id = Number(c.req.param('id'));
    const report = Number.isSafeInteger(id) && (await storedReport(c.var.db, c.var.userId, id));
    return report ? c.json(report) : c.json({ error: 'no such review' }, 404);
  })
  .post('/coach/review', signedIn, accountLimit, SMALL, today('json'), async (c) => {
    if (!(await pro(c))) return c.json(NEEDS_PRO, 402);
    const asked = await review(c.env, c.var.db, c.var.userId, c.req.valid('json').today);
    switch (asked.kind) {
      case 'written':
        return c.json(asked.report);
      case 'refused':
        return c.body(null, 204);
      case 'too few days':
        return tooFewDays(c, asked.trainedDays);
      case 'daily limit':
        return c.json(
          { error: 'this account has had all its reviews for today', limit: 'daily' },
          429,
        );
    }
  })
  .post(
    '/coach/next',
    signedIn,
    accountLimit,
    SMALL,
    zValidator('json', z.object({ profile: profileSchema }), (result, c) => {
      if (!result.success)
        return c.json({ error: 'expected { profile: { goal, daysAWeek, minutes, avoid } }' }, 400);
    }),
    async (c) => {
      if (!(await pro(c))) return c.json(NEEDS_PRO, 402);
      const planned = await next(c.env, c.var.db, c.var.userId, c.req.valid('json').profile);
      switch (planned.kind) {
        case 'written':
          return c.json(planned.report);
        case 'refused':
          return c.body(null, 204);
        case 'no review':
          return c.json({ error: 'the coach has no review to follow yet' }, 409);
        case 'limit':
          return c.json({ error: 'this review has had all its challenges', limit: 'daily' }, 429);
      }
    },
  );
