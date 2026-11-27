import { drizzle } from 'drizzle-orm/expo-sqlite';
import { migrate } from 'drizzle-orm/expo-sqlite/migrator';
import type { SQLiteAsyncInsertBuilder, SQLiteTable } from 'drizzle-orm/sqlite-core';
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

type Connection = ReturnType<typeof open>;
type SQLiteTransaction = Parameters<Parameters<Connection['transaction']>[0]>[0];

type WriteResult = ReturnType<ReturnType<SQLiteTransaction['delete']>['run']>;
export type Transaction = Pick<SQLiteTransaction, 'select' | 'query' | 'update' | 'delete'> & {
  insert<T extends SQLiteTable>(table: T): SQLiteAsyncInsertBuilder<T, 'sync', WriteResult, 'all'>;
};

export function sqliteConnection() {
  if (!opened) throw new Error('The database is used before startup opened it');
  return opened;
}

export const db = (): Pick<Connection, 'select' | 'query'> => sqliteConnection();

export const studioDatabase = () => sqliteConnection().$client;
