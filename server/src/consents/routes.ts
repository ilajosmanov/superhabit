import { Hono } from 'hono';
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
  async (c) => {
    const body = consentChange.safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.json({ error: 'expected { kind, policyVersion, granted }' }, 400);
    await changeConsent(c.var.db, c.env.TRACES, c.var.userId, body.data);
    return c.body(null, 204);
  },
);
