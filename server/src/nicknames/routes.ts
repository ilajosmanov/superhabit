import { zValidator } from '@hono/zod-validator';
import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { z } from 'zod';

import { accountLimit } from '../auth/account-limit';
import { signedIn } from '../auth/signed-in';
import type { SignedInRoute } from '../env';
import { checkNickname, claimNickname, validNickname } from './store';

const named = z.object({ name: z.string().trim().max(100) });

export const nicknameRoutes = new Hono<SignedInRoute>()
  .get(
    '/nickname/check',
    signedIn,
    accountLimit,
    zValidator('query', named, (result, c) => {
      if (!result.success) return c.json({ error: 'expected ?name=' }, 400);
    }),
    async (c) => c.json(await checkNickname(c.var.db, c.req.valid('query').name)),
  )
  .put(
    '/nickname',
    signedIn,
    accountLimit,
    bodyLimit({ maxSize: 4096, onError: (c) => c.json({ error: 'over 4 KB' }, 413) }),
    zValidator('json', named, (result, c) => {
      if (!result.success) return c.json({ error: 'expected { name }' }, 400);
    }),
    async (c) => {
      const { name } = c.req.valid('json');
      if (!validNickname(name)) {
        return c.json({ error: '3 to 20 letters, digits, . or _, starting with a letter' }, 400);
      }
      const claimed = await claimNickname(c.var.db, c.var.userId, name);
      if (claimed !== 'claimed') return c.json({ problem: claimed }, 409);
      return c.body(null, 204);
    },
  );
