import { drizzle } from 'drizzle-orm/node-sqlite';
import { migrate } from 'drizzle-orm/node-sqlite/migrator';
import { DatabaseSync } from 'node:sqlite';

import { relations } from '@/storage/relations';
import { settings } from '@/storage/schema';

const opened = drizzle({ client: new DatabaseSync(':memory:'), relations });

export const db = () => opened;
export const sqliteConnection = db;

export const migrateDatabase = async () => {
  migrate(opened, { migrationsFolder: 'src/storage/migrations' });
  const account = { id: 'local', name: 'You', image: null };
  opened.insert(settings).values({ key: 'account', value: account }).onConflictDoNothing().run();
};
