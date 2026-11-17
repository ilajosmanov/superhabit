import { eq } from 'drizzle-orm';

import { transact } from '@/storage/changes';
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
 * - shared clips without the RepRepGo mark: free shares are made again with it (`challenges/shared-clip.ts`);
 * - the skeleton drawn over a replayed video: not built.
 * shortcut: a row on this phone, flipped by Profile's test switch (dev app only); replace with the store's
 * entitlement (and the server's check) when payments come.
 */
export const isPaid = () =>
  db().select().from(settings).where(eq(settings.key, KEY)).get() !== undefined;

export function setPaid(on: boolean) {
  transact((tx) => {
    if (on) tx.insert(settings).values({ key: KEY, value: true }).onConflictDoNothing().run();
    else tx.delete(settings).where(eq(settings.key, KEY)).run();
  });
}
