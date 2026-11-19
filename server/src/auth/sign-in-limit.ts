import { createMiddleware } from 'hono/factory';

import type { Route } from '../env';

const perIp = (limiter: 'AUTH_LIMIT' | 'ANONYMOUS_LIMIT') =>
  createMiddleware<Route>(async (c, next) => {
    const { success } = await c.env[limiter].limit({ key: c.req.header('cf-connecting-ip') ?? '' });
    if (!success) return c.json({ error: 'too many tries, wait a minute' }, 429);
    await next();
  });

export const signInLimit = perIp('AUTH_LIMIT');

export const anonymousLimit = perIp('ANONYMOUS_LIMIT');
