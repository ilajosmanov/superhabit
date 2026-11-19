import * as Sentry from '@sentry/cloudflare';
import { Hono } from 'hono';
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
  /**
   * A phone's outbox rows, oldest first: `{ changes: [{ entity, entityId, op, payload }] }`. Answers one
   * result per change, `{ ok: true }` or `{ ok: false, reason }`; a refused change doesn't stop the rest.
   */
  .post(
    '/sync',
    // Signed in first: a stranger's chunked upload is turned away before it's read.
    signedIn,
    accountLimit,
    bodyLimit({ maxSize: 1024 * 1024, onError: (c) => c.json({ error: 'over 1 MB' }, 413) }),
    async (c) => {
      const body = z
        .object({ changes: z.array(z.unknown()).max(MAX_CHANGES) })
        .safeParse(await c.req.json().catch(() => null));
      if (!body.success) {
        return c.json({ error: `expected { changes: [...] }, at most ${MAX_CHANGES}` }, 400);
      }
      const checked = body.data.changes.map((raw) => change.safeParse(raw));
      await applyChanges(
        c.var.db,
        c.var.userId,
        checked.flatMap((result) => (result.success ? [result.data] : [])),
      );
      return c.json({
        results: checked.map((result) =>
          result.success ? { ok: true } : { ok: false, reason: z.prettifyError(result.error) },
        ),
      });
    },
  )
  /**
   * The account's rows written after the cursor `after` (0 for all), oldest first, in pages:
   * `{ rows: [{ entity, row }], cursor, more }`. The phone sends its own changes first. Only Pro pulls (402
   * otherwise): every account sends, for the leagues and shared traces, but getting it back is Pro's.
   */
  .get('/sync', signedIn, accountLimit, async (c) => {
    const after = z.coerce
      .number()
      .pipe(z.int().nonnegative())
      .safeParse(c.req.query('after') ?? 0);
    if (!after.success) return c.json({ error: 'after: a cursor from the last page' }, 400);
    // RevenueCat down (or its key missing): pulling your own rows is let through rather than failed.
    const pro = await isPro(c.env, c.var.db, c.var.userId).catch((error: unknown) => {
      Sentry.captureException(error);
      return true;
    });
    if (!pro) return c.json({ error: 'pulling needs Pro' }, 402);
    return c.json(await changesAfter(c.var.db, c.var.userId, after.data));
  });
