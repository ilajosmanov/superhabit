import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { createMiddleware } from 'hono/factory';
import { z } from 'zod';

import { accountLimit } from '../auth/account-limit';
import { signedIn } from '../auth/signed-in';
import type { SignedInRoute } from '../env';
import { board, chooseVisibility } from './store';

const member = createMiddleware<SignedInRoute>(async (c, next) => {
  if (c.var.anonymous) return c.json({ error: 'sign in to join the league' }, 403);
  await next();
});

export const leagueRoutes = new Hono<SignedInRoute>()
  .get('/leaderboard', signedIn, member, accountLimit, async (c) => {
    const yours = await board(c.var.db, c.var.userId, Date.now());
    if (!yours) return c.json({ error: 'last week is closing' }, 503);
    return c.json(yours);
  })
  .put(
    '/leaderboard/visibility',
    signedIn,
    member,
    accountLimit,
    bodyLimit({ maxSize: 4096, onError: (c) => c.json({ error: 'over 4 KB' }, 413) }),
    async (c) => {
      const body = z
        .object({ visible: z.boolean() })
        .safeParse(await c.req.json().catch(() => null));
      if (!body.success) return c.json({ error: 'expected { visible }' }, 400);
      await chooseVisibility(c.var.db, c.var.userId, body.data.visible);
      return c.body(null, 204);
    },
  );
