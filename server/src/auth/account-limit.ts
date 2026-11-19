import { createMiddleware } from 'hono/factory';
import { routePath } from 'hono/route';

import type { SignedInRoute } from '../env';

export const accountLimit = createMiddleware<SignedInRoute>(async (c, next) => {
  const key = `${c.req.method} ${routePath(c)} ${c.var.userId}`;
  const { success } = await c.env.ACCOUNT_LIMIT.limit({ key });
  if (!success) return c.json({ error: 'too many calls, wait a minute' }, 429);
  await next();
});
