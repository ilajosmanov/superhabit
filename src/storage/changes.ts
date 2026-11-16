import { getTableConfig } from 'drizzle-orm/sqlite-core';
import { assign, fromCallback, setup } from 'xstate';

import { db, type Transaction } from './database';
import * as schema from './schema';

/** A table, by its name in `schema.ts`. */
export type Table = keyof typeof schema;

/** What one committed write changed; `workoutId` when it was only that workout's row and its sets. */
export type Change = { tables: readonly Table[]; workoutId?: string | undefined };

const TABLES = Object.entries(schema).flatMap(([name, table]) =>
  isTable(name) ? [{ name, table }] : [],
);
function isTable(name: string): name is Table {
  return name in schema;
}

const listeners = new Set<(change: Change) => void>();

const NAMES = new Map<unknown, Table>(TABLES.map(({ name, table }) => [table, name]));

// A delete also removes the rows that cascade from it (a workout's sets), in a table the write never named.
const CASCADES = TABLES.flatMap(({ name: child, table }) =>
  getTableConfig(table).foreignKeys.flatMap((key) => {
    const parent = NAMES.get(key.reference().foreignTable);
    return parent && key.onDelete === 'cascade' ? [{ parent, child }] : [];
  }),
);

/**
 * Every write: one transaction, and once it has committed the snapshots kept in memory (`live`) read the
 * tables it wrote again, before this returns, so a screen opened right after has what was just written.
 * The tables are the ones the transaction inserted into, updated or deleted from; no store names them.
 * `workoutId` when it wrote only that workout's row and sets, which are then read alone. SQLite's own
 * change hook can't do this: it answers later, and once per row.
 */
export function transact<T>(write: (tx: Transaction) => T, workoutId?: string): T {
  const wrote = new Set<Table>();
  // shortcut: sees `tx.insert/update/delete(table)` only, which is every write there is. A raw `tx.run(sql)`
  // write, `tx.with(...)` or a nested `tx.transaction` would go unannounced: record them here when one is added.
  // Kept here, not returned through drizzle: its `transaction` type refuses a result it can't see.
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

// Listens first, then asks for the first read (everything changed), so no write falls between the two.
const changes = fromCallback<Changed>(({ sendBack }) => {
  const listener = (change: Change) => sendBack({ type: 'changed', ...change });
  listeners.add(listener);
  listener({ tables: TABLES.map(({ name }) => name) });
  return () => {
    listeners.delete(listener);
  };
});

/**
 * A machine that keeps what `read` returns in memory and reads again on every change, before the write
 * that made it returns: `read` gets the last value (null the first time) and the change, and returns the
 * same value when none of its tables changed. A read that fails is kept as `error`, never thrown here
 * (an actor that throws keeps its listener): its provider shows Retry for the first read and throws for
 * a later one.
 */
// Positional generics (no type assertions allowed): context, events, actors.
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
