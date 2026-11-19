import { getTableConfig } from 'drizzle-orm/sqlite-core';
import { assign, fromCallback, setup } from 'xstate';

import { db, type Transaction } from './database';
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

export function transact<T>(write: (tx: Transaction) => T, workoutId?: string): T {
  const wrote = new Set<Table>();
  // shortcut: sees `tx.insert/update/delete(table)` only, which is every write there is. A raw `tx.run(sql)`
  // write, `tx.with(...)` or a nested `tx.transaction` would go unannounced: record them here when one is added.
  const results: T[] = [];
  db().transaction((tx) => {
    const recording = new Proxy(tx, {
      get(target, key) {
        const value: unknown = Reflect.get(target, key);
        if (typeof value !== 'function') return value;
        if (key !== 'insert' && key !== 'update' && key !== 'delete') return value.bind(target);
        return (table: unknown) => {
          const name = NAMES.get(table);
          if (name) wrote.add(name);
          if (key === 'delete')
            for (const { parent, child } of CASCADES) if (parent === name) wrote.add(child);
          return Reflect.apply(value, target, [table]);
        };
      },
    });
    results.push(write(recording));
  });
  if (wrote.size > 0) for (const listener of listeners) listener({ tables: [...wrote], workoutId });
  return results[0];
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
