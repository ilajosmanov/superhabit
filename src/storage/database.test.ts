import { describe, expect, it } from 'vite-plus/test';

import { db, migrateDatabase } from './__fixtures__/database';
import * as schema from './schema';

describe('migrations', () => {
  it('create every table and column the schema reads', async () => {
    await migrateDatabase();
    for (const table of Object.values(schema)) {
      expect(() => db().select().from(table).all()).not.toThrow();
    }
  });
});
