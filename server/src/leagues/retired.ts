import { zValidator } from '@hono/zod-validator';
import { eq } from 'drizzle-orm';
import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { z } from 'zod';

import { addDays } from '@/lib/day';

import { accountLimit } from '../auth/account-limit';
import { notAnonymous, signedIn } from '../auth/signed-in';
import { user } from '../db/schema';
import type { SignedInRoute } from '../env';

const DAY_MS = 24 * 60 * 60 * 1000;

const weekOf = (now: number) => {
  const date = new Date(now);
  return addDays(date.toISOString().slice(0, 10), -((date.getUTCDay() + 6) % 7));
};

// shortcut: the League tab is gone; a fixed board with only the caller keeps store builds that still show it working, delete this file once those builds are retired.
export const retiredLeagueRoutes = new Hono<SignedInRoute>()
  .use('/leaderboard/*', signedIn, notAnonymous, accountLimit)
  .get('/leaderboard', async (c) => {
    const [you] = await c.var.db
      .select({ name: user.name, image: user.image })
      .from(user)
      .where(eq(user.id, c.var.userId));
    const week = weekOf(Date.now());
    return c.json({
      week,
      endsAt: Date.parse(`${week}T00:00:00Z`) + 7 * DAY_MS,
      league: 'bronze',
      up: 0,
      down: 0,
      zone: 0,
      visible: false,
      rows: [
        {
          rank: 1,
          you: true,
          name: you?.name ?? null,
          image: you?.image ?? null,
          points: 0,
          league: 'bronze',
          move: 'stay',
        },
      ],
      others: [],
      last: null,
      rates: [],
      bonus: { perDay: 0, days: 1 },
    });
  })
  .put(
    '/leaderboard/visibility',
    bodyLimit({ maxSize: 4096, onError: (c) => c.json({ error: 'over 4 KB' }, 413) }),
    zValidator('json', z.object({ visible: z.boolean() }), (result, c) => {
      if (!result.success) return c.json({ error: 'expected { visible }' }, 400);
    }),
    (c) => c.body(null, 204),
  );
