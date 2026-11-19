import { eq } from 'drizzle-orm';
import { z } from 'zod';

import type { Db } from '../db/db';
import { proUntil } from '../db/schema';
import type { Bindings } from '../env';

/** RevenueCat's active entitlements of one customer (API v2); the app has one entitlement, Pro. */
const active = z.object({
  items: z.array(z.object({ expires_at: z.number().nullable() })),
});

/** How long RevenueCat's yes is kept at most: a refund or a transfer to another account shows within a day. */
const KEPT_MS = 24 * 60 * 60_000;

/**
 * Whether the account is on Pro. The phone's RevenueCat customer is our user id, so RevenueCat is asked by
 * it; its yes is kept until the period it reported ends, or a day. Throws when RevenueCat can't answer.
 */
export async function isPro(env: Bindings, db: Db, userId: string): Promise<boolean> {
  const [kept] = await db.select().from(proUntil).where(eq(proUntil.userId, userId));
  if (kept && kept.until > Date.now()) return true;
  const response = await fetch(
    `https://api.revenuecat.com/v2/projects/${env.REVENUECAT_PROJECT_ID}/customers/${encodeURIComponent(userId)}/active_entitlements`,
    // Well inside the phone's 20 s, so a stalled RevenueCat fails open instead of failing the pull.
    {
      headers: { authorization: `Bearer ${env.REVENUECAT_SECRET_KEY}` },
      signal: AbortSignal.timeout(5_000),
    },
  );
  // Never bought anything: RevenueCat has no such customer.
  const items = response.status === 404 ? [] : await entitlements(response);
  if (items.length === 0) {
    if (kept) await db.delete(proUntil).where(eq(proUntil.userId, userId));
    return false;
  }
  // No end (`null`) counts as later than the day kept.
  const until = Math.min(
    Date.now() + KEPT_MS,
    Math.max(...items.map((item) => item.expires_at ?? Number.POSITIVE_INFINITY)),
  );
  await db
    .insert(proUntil)
    .values({ userId, until })
    .onConflictDoUpdate({ target: proUntil.userId, set: { until } });
  return true;
}

async function entitlements(response: Response) {
  if (!response.ok) throw new Error(`RevenueCat: ${response.status} ${await response.text()}`);
  return active.parse(await response.json()).items;
}
