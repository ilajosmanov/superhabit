import type { Context } from 'hono';
import { createMiddleware } from 'hono/factory';

import { open } from '../db/db';
import type { Route, SignedInRoute } from '../env';
import { createAuth } from './auth';

export const fromAnotherSite = <E extends Route>(c: Context<E>) => {
  const origin = c.req.header('origin');
  return origin !== undefined && origin !== new URL(c.env.BETTER_AUTH_URL).origin;
};

export const sessionOf = <E extends Route>(c: Context<E>, db = open(c.env)) =>
  createAuth(c.env, db).api.getSession({
    headers: c.req.raw.headers,
    query: { disableRefresh: true },
  });

export const signedIn = createMiddleware<SignedInRoute>(async (c, next) => {
  if (c.req.method !== 'GET' && c.req.method !== 'HEAD' && fromAnotherSite(c)) {
    return c.json({ error: 'not from this site' }, 403);
  }
  const db = open(c.env);
  const session = await sessionOf(c, db);
  if (!session) return c.json({ error: 'signed out' }, 401);
  c.set('db', db);
  c.set('userId', session.user.id);
  c.set('anonymous', session.user.isAnonymous === true);
  await next();
});
