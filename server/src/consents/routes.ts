import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { bodyLimit } from 'hono/body-limit';
import { z } from 'zod';

import { installFacts, tellMetaInstall } from '../ads/store';
import { accountLimit } from '../auth/account-limit';
import { signedIn } from '../auth/signed-in';
import type { SignedInRoute } from '../env';
import { changeConsent } from './store';

const decision = {
  policyVersion: z.iso.date(),
  delivery: z.object({ installId: z.uuid(), sequence: z.int().positive() }).optional(),
};

const consentChange = z.union([
  z.object({ kind: z.enum(['traces', 'video']), ...decision, granted: z.boolean() }),
  z.object({
    kind: z.literal('ads'),
    ...decision,
    granted: z.literal(true),
    install: installFacts,
  }),
  z.object({ kind: z.literal('ads'), ...decision, granted: z.literal(false) }),
]);

export const consentRoutes = new Hono<SignedInRoute>().put(
  '/consent',
  signedIn,
  accountLimit,
  bodyLimit({ maxSize: 4096, onError: (c) => c.json({ error: 'over 4 KB' }, 413) }),
  zValidator('json', consentChange, (result, c) => {
    if (!result.success)
      return c.json(
        {
          error:
            'expected { kind, policyVersion, granted }, install with an ads grant, and { installId, sequence } if providing delivery',
        },
        400,
      );
  }),
  async (c) => {
    const change = c.req.valid('json');
    const applied = await changeConsent(c.var.db, c.env.TRACES, c.var.userId, change);
    if (applied && change.kind === 'ads' && change.granted)
      c.executionCtx.waitUntil(
        tellMetaInstall(c.env, change.install, {
          ip: c.req.header('cf-connecting-ip'),
          userAgent: c.req.header('user-agent'),
        }),
      );
    return c.body(null, 204);
  },
);
