import { sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/d1';
import type { SQLiteColumn } from 'drizzle-orm/sqlite-core';

import { authRelations } from './schema';

export const open = (env: Env) => drizzle(env.DB, { relations: authRelations });
export type Db = ReturnType<typeof open>;

export const inList = (column: SQLiteColumn, values: readonly string[]) =>
  sql`${column} in (select value from json_each(${JSON.stringify(values)}))`;
