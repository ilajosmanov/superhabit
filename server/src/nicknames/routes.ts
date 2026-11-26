import { zValidator } from '@hono/zod-validator';
import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { z } from 'zod';

import { naming, nickname, STATUS } from '@/arenas/contract';

import { accountLimit } from '../auth/account-limit';
import { notAnonymous, notDeleting, signedIn } from '../auth/signed-in';
import type { SignedInRoute } from '../env';
import { checkNickname, claimNickname } from './store';

const SHAPE = '3 to 20 letters, digits, . or _, starting with a letter';

export const nicknameRoutes = new Hono<SignedInRoute>()
  .get(
    '/nickname/check',
    signedIn,
    notAnonymous,
    accountLimit,
    zValidator('query', naming.pipe(z.object({ name: nickname })), (result, c) => {
      if (!result.success) return c.json({ error: SHAPE }, 400);
    }),
    async (c) => c.json(await checkNickname(c.var.db, c.req.valid('query').name)),
  )
  .put(
    '/nickname',
    signedIn,
    notAnonymous,
    notDeleting,
    accountLimit,
    bodyLimit({ maxSize: 4096, onError: (c) => c.json({ error: 'over 4 KB' }, 413) }),
    zValidator('json', naming.pipe(z.object({ name: nickname })), (result, c) => {
      if (!result.success) return c.json({ error: SHAPE }, 400);
    }),
    async (c) => {
      const claimed = await claimNickname(c.var.db, c.var.userId, c.req.valid('json').name);
      if (claimed !== 'claimed') return c.json({ problem: claimed }, STATUS[claimed]);
      return c.body(null, 204);
    },
  );
