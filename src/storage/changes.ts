import { sql } from 'drizzle-orm';
import { getTableConfig, type SQLiteTable } from 'drizzle-orm/sqlite-core';
import { assign, fromCallback, setup } from 'xstate';

import { sqliteConnection, type Transaction } from './database';
import * as schema from './schema';

export type Table = keyof typeof schema;

export type Change = { tables: readonly Table[]; workoutId?: string | undefined };

const TABLES = Object.entries(schema).flatMap(([name, table]) =>
  isTable(name) ? [{ name, table }] : [],
);
function isTable(name: string): name is Table {
  return name in schema;
}

const listeners = new Set<(change: Change) => void>();

const NAMES = new Map<unknown, Table>(TABLES.map(({ name, table }) => [table, name]));

const CASCADES = TABLES.flatMap(({ name: child, table }) =>
  getTableConfig(table).foreignKeys.flatMap((key) => {
    const parent = NAMES.get(key.reference().foreignTable);
    return parent && key.onDelete === 'cascade' ? [{ parent, child }] : [];
  }),
);

export function transact<T>(
  write: (tx: Transaction) => T,
  { workoutId, foreignKeys = true }: { workoutId?: string; foreignKeys?: boolean } = {},
): T {
  const wrote = new Set<Table>();
  function record(table: SQLiteTable, deleting = false) {
    const name = NAMES.get(table);
    if (!name) return;
    wrote.add(name);
    if (deleting) for (const { parent, child } of CASCADES) if (parent === name) wrote.add(child);
  }
  const connection = sqliteConnection();
  if (!foreignKeys) connection.run(sql`PRAGMA foreign_keys = OFF`);
  let result: { value: T };
  try {
    result = connection.transaction((tx) => ({
      value: write({
        select: tx.select.bind(tx),
        query: tx.query,
        insert: (table) => {
          record(table);
          return tx.insert(table);
        },
        update: (table) => {
          record(table);
          return tx.update(table);
        },
        delete: (table) => {
          record(table, true);
          return tx.delete(table);
        },
      }),
    }));
  } finally {
    if (!foreignKeys) connection.run(sql`PRAGMA foreign_keys = ON`);
  }
  if (wrote.size > 0) for (const listener of listeners) listener({ tables: [...wrote], workoutId });
  return result.value;
}

type Changed = { type: 'changed' } & Change;

const changes = fromCallback<Changed>(({ sendBack }) => {
  const listener = (change: Change) => sendBack({ type: 'changed', ...change });
  listeners.add(listener);
  listener({ tables: TABLES.map(({ name }) => name) });
  return () => {
    listeners.delete(listener);
  };
});

export const live = <T>(read: (was: T | null, change: Change) => T) =>
  setup<{ value: T | null; error: string }, Changed, { changes: typeof changes }>({
    actors: { changes },
  }).createMachine({
    context: { value: null, error: '' },
    invoke: { src: 'changes' },
    on: {
      changed: {
        actions: assign(({ context, event }) => {
          try {
            return { value: read(context.value, event) };
          } catch (error) {
            return { error: String(error) };
          }
        }),
      },
    },
  });
