import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { bodyLimit } from 'hono/body-limit';
import { z } from 'zod';

import { accountLimit } from '../auth/account-limit';
import { signedIn } from '../auth/signed-in';
import type { SignedInRoute } from '../env';
import { changeConsent } from './store';

const consentChange = z.object({
  kind: z.enum(['traces', 'video']),
  policyVersion: z.iso.date(),
  granted: z.boolean(),
});

export const consentRoutes = new Hono<SignedInRoute>().put(
  '/consent',
  signedIn,
  accountLimit,
  bodyLimit({ maxSize: 4096, onError: (c) => c.json({ error: 'over 4 KB' }, 413) }),
  zValidator('json', consentChange, (result, c) => {
    if (!result.success) return c.json({ error: 'expected { kind, policyVersion, granted }' }, 400);
  }),
  async (c) => {
    await changeConsent(c.var.db, c.env.TRACES, c.var.userId, c.req.valid('json'));
    return c.body(null, 204);
  },
);
