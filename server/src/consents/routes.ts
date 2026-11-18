import { Hono } from 'hono';
import { z } from 'zod';

import { accountLimit } from '../auth/account-limit';
import { signedIn } from '../auth/signed-in';
import type { SignedInRoute } from '../env';
import { changeConsent } from './store';

const consentChange = z.object({
  kind: z.enum(['traces', 'video']),
  // A date (`2026-11-14`): versions compare as text, so a newer policy replaces an older one.
  policyVersion: z.iso.date(),
  granted: z.boolean(),
});

export const consentRoutes = new Hono<SignedInRoute>()
  /**
   * Gives or withdraws a consent: `{ kind: 'traces' | 'video', policyVersion, granted }`. Withdrawing
   * traces deletes those shared.
   */
  .put('/consent', signedIn, accountLimit, async (c) => {
    const body = consentChange.safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.json({ error: 'expected { kind, policyVersion, granted }' }, 400);
    await changeConsent(c.var.db, c.env.TRACES, c.var.userId, body.data);
    return c.body(null, 204);
  });
