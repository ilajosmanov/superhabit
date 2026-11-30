import * as Sentry from '@sentry/cloudflare';
import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { bodyLimit } from 'hono/body-limit';
import { z } from 'zod';

import { accountLimit } from '../auth/account-limit';
import { signedIn } from '../auth/signed-in';
import type { SignedInRoute } from '../env';
import { isPro } from '../pro/pro';
import { change } from './changes';
import { applyChanges, changesAfter } from './store';

const MAX_CHANGES = 50;

export const syncRoutes = new Hono<SignedInRoute>()
  .post(
    '/sync',
    signedIn,
    accountLimit,
    bodyLimit({ maxSize: 1024 * 1024, onError: (c) => c.json({ error: 'over 1 MB' }, 413) }),
    zValidator(
      'json',
      z.object({ changes: z.array(z.unknown()).max(MAX_CHANGES) }),
      (result, c) => {
        if (!result.success) {
          return c.json({ error: `expected { changes: [...] }, at most ${MAX_CHANGES}` }, 400);
        }
      },
    ),
    async (c) => {
      const checked = c.req.valid('json').changes.map((raw) => change.safeParse(raw));
      const retryAt = await applyChanges(
        c.var.db,
        c.var.userId,
        checked.flatMap((result) => (result.success ? [result.data] : [])),
      );
      if (retryAt !== null) {
        c.header('Retry-After', new Date(retryAt).toUTCString());
        return c.json({ error: 'this account has sent all it may today', retryAt }, 429);
      }
      return c.json({
        results: checked.map((result) =>
          result.success ? { ok: true } : { ok: false, reason: z.prettifyError(result.error) },
        ),
      });
    },
  )
  .get(
    '/sync',
    signedIn,
    accountLimit,
    zValidator(
      'query',
      z.object({ after: z.coerce.number().pipe(z.int().nonnegative()).default(0) }),
      (result, c) => {
        if (!result.success) return c.json({ error: 'after: a cursor from the last page' }, 400);
      },
    ),
    async (c) => {
      const pro = await isPro(c.env, c.var.db, c.var.userId).catch((error: unknown) => {
        Sentry.captureException(error);
        return true;
      });
      if (!pro) return c.json({ error: 'pulling needs Pro' }, 402);
      return c.json(await changesAfter(c.var.db, c.var.userId, c.req.valid('query').after));
    },
  );
