import { eq } from 'drizzle-orm';

import { db } from '@/storage/database';
import { settings } from '@/storage/schema';

const KEY = 'paid';

/**
 * Whether you pay (Monetization Plan). The one switch every paid feature reads: screens through
 * `useAccount().paid`, startup through `isPaid()`. What it unlocks:
 * - streak freezes: earned only when paid (`streak/streak.ts`, `streak/store.ts`);
 * - complex challenges (more than one exercise or part, or a ladder; ours retuned don't count):
 *   `FREE_COMPLEX_CHALLENGES` at a time free, unlimited paid (`countsToLimit` in `challenges/builder.ts`;
 *   see `complex-limit.tsx`);
 * - shared clips without a watermark: not built (`shareTake` in `challenges/components/session-viewer.tsx`);
 * - the skeleton drawn over a replayed video: not built.
 * shortcut: a row on this phone, flipped by Profile's test switch (dev app only); replace with the store's
 * entitlement (and the server's check) when payments come.
 */
export const paidRows = () => db().select().from(settings).where(eq(settings.key, KEY));

export const isPaid = () => paidRows().get() !== undefined;

export function setPaid(on: boolean) {
  if (on) db().insert(settings).values({ key: KEY, value: true }).onConflictDoNothing().run();
  else db().delete(settings).where(eq(settings.key, KEY)).run();
}
