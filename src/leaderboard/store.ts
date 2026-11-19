import { eq } from 'drizzle-orm';

import { transact } from '@/storage/changes';
import { db } from '@/storage/database';
import { settings } from '@/storage/schema';

const KEY = 'league_result_seen';

export function resultSeen(): string | null {
  try {
    const value = db().select().from(settings).where(eq(settings.key, KEY)).get()?.value;
    return typeof value === 'string' ? value : null;
  } catch (error) {
    console.warn('[leaderboard] seen', error);
    return null;
  }
}

export function seeResult(week: string) {
  try {
    transact((tx) =>
      tx
        .insert(settings)
        .values({ key: KEY, value: week })
        .onConflictDoUpdate({ target: settings.key, set: { value: week } })
        .run(),
    );
  } catch (error) {
    console.warn('[leaderboard] seen', error);
  }
}
