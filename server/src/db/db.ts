import { drizzle } from 'drizzle-orm/d1';

import { authRelations } from './schema';

export const open = (env: Env) => drizzle(env.DB, { relations: authRelations });
export type Db = ReturnType<typeof open>;
