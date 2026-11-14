import { Hono } from 'hono';
import { createMiddleware } from 'hono/factory';
import { z } from 'zod';

import { accountLimit } from '../auth/account-limit';
import { signedIn } from '../auth/signed-in';
import type { SignedInRoute } from '../env';
import { board, chooseVisibility } from './store';

/** Anonymous users never join a league: no board, no place, no choice. Their sets count once they sign in. */
const member = createMiddleware<SignedInRoute>(async (c, next) => {
  if (c.var.anonymous) return c.json({ error: 'sign in to join the league' }, 403);
  await next();
});

export const leagueRoutes = new Hono<SignedInRoute>()
  /**
   * Your board this week: `{ week, endsAt, league, up, down, visible, rows: [{ rank, you, name, image,
   * points }], zone, last: { week, league, rank, points } | null, rates: [{ exercise, per, points }],
   * bonus: { perDay, days } }`, where `up` and `down` count the places that move and `zone` the places at
   * each end that can. 503 for the moment last week closes; 403 for an anonymous user.
   */
  .get('/leaderboard', signedIn, member, accountLimit, async (c) => {
    const yours = await board(c.var.db, c.var.userId, Date.now());
    if (!yours) return c.json({ error: 'last week is closing' }, 503);
    return c.json(yours);
  })
  /** Whether others see your name and photo: `{ visible }`. */
  .put('/leaderboard/visibility', signedIn, member, async (c) => {
    const body = z.object({ visible: z.boolean() }).safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.json({ error: 'expected { visible }' }, 400);
    await chooseVisibility(c.var.db, c.var.userId, body.data.visible);
    return c.body(null, 204);
  });
