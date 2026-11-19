import type { Db } from '../db/db';
import { waitlist } from '../db/schema';

export async function join(db: Db, email: string) {
  await db
    .insert(waitlist)
    .values({ email, platform: 'ios', joinedAt: Date.now() })
    .onConflictDoNothing();
}
