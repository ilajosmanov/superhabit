import { eq } from 'drizzle-orm';
import { z } from 'zod';

import type { Db } from '../db/db';
import { proUntil } from '../db/schema';
import type { Bindings } from '../env';

const active = z.object({
  items: z.array(z.object({ expires_at: z.number().nullable() })),
});

const KEPT_MS = 24 * 60 * 60_000;

export async function isPro(env: Bindings, db: Db, userId: string): Promise<boolean> {
  const [kept] = await db.select().from(proUntil).where(eq(proUntil.userId, userId));
  if (kept && kept.until > Date.now()) return true;
  const response = await fetch(
    `https://api.revenuecat.com/v2/projects/${env.REVENUECAT_PROJECT_ID}/customers/${encodeURIComponent(userId)}/active_entitlements`,
    {
      headers: { authorization: `Bearer ${env.REVENUECAT_SECRET_KEY}` },
      signal: AbortSignal.timeout(5_000),
    },
  );
  const items = response.status === 404 ? [] : await entitlements(response);
  if (items.length === 0) {
    if (kept) await db.delete(proUntil).where(eq(proUntil.userId, userId));
    return false;
  }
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
