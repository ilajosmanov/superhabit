import { createMiddleware } from 'hono/factory';

import type { Route } from '../env';

/** Calls per caller (IP) by one of Cloudflare's rate limiters: Better Auth's own counts live in one isolate's memory. */
const perIp = (limiter: 'AUTH_LIMIT' | 'ANONYMOUS_LIMIT') =>
  createMiddleware<Route>(async (c, next) => {
    const { success } = await c.env[limiter].limit({ key: c.req.header('cf-connecting-ip') ?? '' });
    if (!success) return c.json({ error: 'too many tries, wait a minute' }, 429);
    await next();
  });

/** Sign-in attempts. */
export const signInLimit = perIp('AUTH_LIMIT');

/** New anonymous users: the per-account limits count each one afresh, so their creation is held tight. */
export const anonymousLimit = perIp('ANONYMOUS_LIMIT');
