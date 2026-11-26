import { eq } from 'drizzle-orm';

import { live, transact } from '@/storage/changes';
import { account } from '@/storage/account';
import { db } from '@/storage/database';
import { settings } from '@/storage/schema';
import { warn } from '@/lib/log';

const SEASON = 'arena_season_seen';
const WELCOME = 'arena_welcome_seen';

const stored = (key: string) => {
  const value = db().select().from(settings).where(eq(settings.key, key)).get()?.value;
  return typeof value === 'string' ? value : null;
};

export const arenasSnapshot = live<{ seasonSeen: string | null; welcomed: boolean }>(
  (was, { tables }) => {
    if (was && !tables.includes('settings')) return was;
    const seen = stored(SEASON);
    const welcomed = stored(WELCOME) !== null;
    return was?.seasonSeen === seen && was.welcomed === welcomed
      ? was
      : { seasonSeen: seen, welcomed };
  },
);

function remember(key: string, value: string) {
  try {
    transact((tx) =>
      tx
        .insert(settings)
        .values({ key, value })
        .onConflictDoUpdate({ target: settings.key, set: { value } })
        .run(),
    );
    return true;
  } catch (error) {
    warn('arenas', 'setting not saved', error, { key });
    return false;
  }
}

export const seeSeason = (month: string) => remember(SEASON, month);

export const seeWelcome = () => remember(WELCOME, 'yes');

const answerKey = (screen: string) => {
  const id = account()?.id;
  return id === undefined ? null : `arena_answer:${id}:${screen}`;
};

export function savedAnswer(screen: string): unknown {
  const key = answerKey(screen);
  return key === null
    ? null
    : (db().select().from(settings).where(eq(settings.key, key)).get()?.value ?? null);
}

export function saveAnswer(screen: string, value: unknown) {
  const key = answerKey(screen);
  if (key === null) return;
  try {
    transact((tx) =>
      value === null
        ? tx.delete(settings).where(eq(settings.key, key)).run()
        : tx
            .insert(settings)
            .values({ key, value })
            .onConflictDoUpdate({ target: settings.key, set: { value } })
            .run(),
    );
  } catch (error) {
    warn('arenas', 'answer not saved', error);
  }
}
