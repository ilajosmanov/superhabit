import { Hono } from 'hono';

import { open } from '../db/db';
import type { Route } from '../env';
import { createAuth } from './auth';
import { anonymousLimit, signInLimit } from './sign-in-limit';

const USED = [
  '/sign-in/social',
  '/sign-in/anonymous',
  '/callback/:id',
  '/get-session',
  '/sign-out',
  '/error',
].map((path) => `/api/auth${path}`);

export const authRoutes = new Hono<Route>()
  .on('POST', '/api/auth/*', signInLimit)
  .post('/api/auth/sign-in/anonymous', anonymousLimit)
  .on(['GET', 'POST'], USED, (c) => createAuth(c.env, open(c.env)).handler(c.req.raw));
