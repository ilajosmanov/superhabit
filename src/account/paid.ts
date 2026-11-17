import { eq } from 'drizzle-orm';
import { z } from 'zod';

import { transact } from '@/storage/changes';
import { db } from '@/storage/database';
import { settings } from '@/storage/schema';

const KEY = 'paid';

/** Shared with the SDK boundary, so the entitlement and offering contracts have no import cycle. */
export type Plan = {
  id: 'yearly' | 'monthly';
  price: string;
  perMonth: string | null;
  trialDays: number | null;
};

export type Pro = {
  plan: Plan['id'] | null;
  trial: boolean;
  /** ISO date-time: the trial or subscription period ends here; null for lifetime access. */
  until: string | null;
  renews: boolean;
  manage: string | null;
};

/**
 * Whether you pay (Monetization Plan). The one switch every paid feature reads: screens through
 * `useAccount().paid`, startup through `isPaid()`. What it unlocks:
 * - streak freezes: earned only when paid (`streak/streak.ts`, `streak/store.ts`);
 * - complex challenges (more than one exercise or part, or a ladder; ours retuned don't count):
 *   `FREE_COMPLEX_CHALLENGES` at a time free, unlimited paid (`countsToLimit` in `challenges/builder.ts`;
 *   see `complex-limit.tsx`);
 * - shared clips without a watermark: not built (`shareTake` in `challenges/components/session-viewer.tsx`);
 * - the skeleton drawn over a replayed video: not built.
 * RevenueCat keeps this phone's copy of the `reprepgo_pro` entitlement; startup and offline reads use that copy.
 * shortcut: no server-side entitlement check yet; add a RevenueCat webhook to the Worker when the server
 * needs to know.
 */
export const isPaid = () => pro() !== null;

const savedPro = z.object({
  plan: z.enum(['yearly', 'monthly']).nullable(),
  trial: z.boolean(),
  until: z.string().nullable(),
  renews: z.boolean(),
  manage: z.string().nullable(),
});

/** The SDK's kept entitlement, independent of whether its product is in the current offering. */
export function pro(): Pro | null {
  const row = db().select().from(settings).where(eq(settings.key, KEY)).get();
  return row ? savedPro.parse(row.value) : null;
}

/** Keeps the phone's copy before returning, so every existing paid reader sees it immediately. */
export function keepPro(next: Pro | null): void {
  if (JSON.stringify(pro()) === JSON.stringify(next)) return;
  transact((tx) => {
    if (next)
      tx.insert(settings)
        .values({ key: KEY, value: next })
        .onConflictDoUpdate({ target: settings.key, set: { value: next } })
        .run();
    else tx.delete(settings).where(eq(settings.key, KEY)).run();
  });
}
