import * as Sentry from '@sentry/cloudflare';
import { Hono, type Context } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { bodyLimit } from 'hono/body-limit';
import { z } from 'zod';

import { accountLimit } from '../auth/account-limit';
import { signedIn } from '../auth/signed-in';
import type { SignedInRoute } from '../env';
import { isPro } from '../pro/pro';
import { latest, polled, start, type Ask } from './jobs';
import { history, month, storedReport, utcToday } from './store';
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

const valid = <T extends 'json' | 'query', S extends z.ZodRawShape>(
  target: T,
  shape: S,
  expected: string,
) =>
  zValidator(target, z.object(shape), (result, c) => {
    if (!result.success) return c.json({ error: `expected ${expected}` }, 400);
  });

const WITHIN_A_DAY = 'with today within a day of UTC';
const askedMonth = valid('query', { today: phoneDay }, `{ today } ${WITHIN_A_DAY}`);
const askedReview = valid(
  'json',
  { job: z.uuid(), today: phoneDay },
  `{ job, today } ${WITHIN_A_DAY}`,
);
const askedNext = valid(
  'json',
  { job: z.uuid(), profile: profileSchema, review: z.int().positive() },
  '{ job, profile: { goal, daysAWeek, minutes, avoid }, review }',
);

const tooFewDays = (c: Context<SignedInRoute>, trainedDays: number) =>
  c.json(
    { error: 'the coach needs more training days', trainedDays, needed: MIN_TRAINED_DAYS },
    409,
  );

const LIMITS = {
  review: 'this account has had all its reviews for today',
  next: 'this review has had all its challenges',
};

async function begun(c: Context<SignedInRoute>, job: string, ask: Ask) {
  const answer = await start(c.env, c.var.db, c.var.userId, job, ask);
  switch (answer.kind) {
    case 'started':
      return c.json({ job: answer.job }, 202);
    case 'too few days':
      return tooFewDays(c, answer.trainedDays);
    case 'no review':
      return c.json({ error: 'the coach has no review to follow yet' }, 409);
    case 'newer review':
      return c.json({ error: 'this account has a newer review', newer: true }, 409);
    case 'limit':
      return c.json({ error: LIMITS[ask.kind], limit: 'daily' }, 429);
    case 'taken':
      return c.json({ error: 'this job id belongs to another ask' }, 400);
  }
}

export const coachRoutes = new Hono<SignedInRoute>()
  .get('/coach/month', signedIn, accountLimit, askedMonth, async (c) => {
    const counted = await month(c.var.db, c.var.userId, c.req.valid('query').today);
    return counted.kind === 'month' ? c.json(counted.month) : tooFewDays(c, counted.trainedDays);
  })
  .get('/coach/history', signedIn, accountLimit, async (c) => {
    if (!(await pro(c))) return c.json(NEEDS_PRO, 402);
    return c.json(await history(c.var.db, c.var.userId));
  })
  .get('/coach/review', signedIn, accountLimit, async (c) => {
    if (!(await pro(c))) return c.json(NEEDS_PRO, 402);
    return c.json(await latest(c.var.db, c.var.userId));
  })
  .get('/coach/review/:id', signedIn, accountLimit, async (c) => {
    if (!(await pro(c))) return c.json(NEEDS_PRO, 402);
    const id = Number(c.req.param('id'));
    const report = Number.isSafeInteger(id) && (await storedReport(c.var.db, c.var.userId, id));
    return report ? c.json(report) : c.json({ error: 'no such review' }, 404);
  })
  .get('/coach/job/:id', signedIn, accountLimit, async (c) => {
    if (!(await pro(c))) return c.json(NEEDS_PRO, 402);
    const job = await polled(c.env, c.var.db, c.var.userId, c.req.param('id'));
    return job ? c.json(job) : c.json({ error: 'no such job' }, 404);
  })
  .post('/coach/review', signedIn, accountLimit, SMALL, askedReview, async (c) => {
    if (!(await pro(c))) return c.json(NEEDS_PRO, 402);
    const { job, today } = c.req.valid('json');
    return begun(c, job, { kind: 'review', today });
  })
  .post('/coach/next', signedIn, accountLimit, SMALL, askedNext, async (c) => {
    if (!(await pro(c))) return c.json(NEEDS_PRO, 402);
    const { job, profile, review } = c.req.valid('json');
    return begun(c, job, { kind: 'next', profile, review });
  });
