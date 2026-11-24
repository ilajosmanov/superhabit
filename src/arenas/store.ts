import { eq } from 'drizzle-orm';

import { live, transact } from '@/storage/changes';
import { db } from '@/storage/database';
import { settings } from '@/storage/schema';

const KEY = 'arena_season_seen';

export const arenasSnapshot = live<{ seasonSeen: string | null }>((was, { tables }) => {
  if (was && !tables.includes('settings')) return was;
  const value = db().select().from(settings).where(eq(settings.key, KEY)).get()?.value;
  return { seasonSeen: typeof value === 'string' ? value : null };
});

export function seeSeason(month: string) {
  try {
    transact((tx) =>
      tx
        .insert(settings)
        .values({ key: KEY, value: month })
        .onConflictDoUpdate({ target: settings.key, set: { value: month } })
        .run(),
    );
    return true;
  } catch (error) {
    console.warn('[arenas] season not saved', error);
    return false;
  }
}
