import { sql } from 'drizzle-orm';

import type { Transaction } from './database';
import * as schema from './schema';

export function clearDatabase(tx: Transaction) {
  tx.run(sql`PRAGMA defer_foreign_keys = ON`);
  for (const table of Object.values(schema)) tx.delete(table).run();
}
