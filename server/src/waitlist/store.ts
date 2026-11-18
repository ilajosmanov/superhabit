import type { Db } from '../db/db';
import { waitlist } from '../db/schema';

export const PLATFORMS = waitlist.platform.enumValues;
export type Platform = (typeof PLATFORMS)[number];

/** Puts an email on a platform's waitlist; joining again changes nothing. */
export async function join(db: Db, email: string, platform: Platform) {
  await db.insert(waitlist).values({ email, platform, joinedAt: Date.now() }).onConflictDoNothing();
}
