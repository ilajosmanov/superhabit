import { drizzle } from 'drizzle-orm/expo-sqlite';
import { migrate } from 'drizzle-orm/expo-sqlite/migrator';
import { openDatabaseSync } from 'expo-sqlite';

import migrations from './migrations/migrations';
import { relations } from './relations';

function open() {
  const sqlite = openDatabaseSync('reprepgo.db', { enableChangeListener: true });
  try {
    sqlite.execSync('PRAGMA foreign_keys = ON');
  } catch (error) {
    sqlite.closeSync();
    throw error;
  }
  return drizzle(sqlite, { relations });
}

let opened: ReturnType<typeof open> | null = null;

export async function migrateDatabase() {
  opened ??= open();
  await migrate(opened, migrations);
}

export type Transaction = Parameters<Parameters<ReturnType<typeof db>['transaction']>[0]>[0];

export function db() {
  if (!opened) throw new Error('The database is used before startup opened it');
  return opened;
}
