import { createMiddleware } from 'hono/factory';
import { routePath } from 'hono/route';

import type { ReaderRoute, SignedInRoute } from '../env';
import { callerOf } from './sign-in-limit';

export const accountLimit = createMiddleware<SignedInRoute>(async (c, next) => {
  const key = `${c.req.method} ${routePath(c)} ${c.var.userId}`;
  const { success } = await c.env.ACCOUNT_LIMIT.limit({ key });
  if (!success) return c.json({ error: 'too many calls, wait a minute' }, 429);
  await next();
});

export const readerLimit = createMiddleware<ReaderRoute>(async (c, next) => {
  const caller = c.var.reader?.userId ?? callerOf(c.req.header('cf-connecting-ip') ?? '');
  const { success } = await c.env.ACCOUNT_LIMIT.limit({
    key: `${c.req.method} ${routePath(c)} ${caller}`,
  });
  if (!success) return c.json({ error: 'too many calls, wait a minute' }, 429);
  await next();
});
