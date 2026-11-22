import { eq } from 'drizzle-orm';

import { transact } from './changes';
import { db, type Transaction } from './database';
import { settings } from './schema';

const KEY = 'install';

export function installId(): string | null {
  const value = db().select().from(settings).where(eq(settings.key, KEY)).get()?.value;
  return typeof value === 'string' ? value : null;
}

export function writeInstallId(tx: Transaction, id: string) {
  tx.insert(settings).values({ key: KEY, value: id }).onConflictDoNothing().run();
}

export function keepInstallId(newId: () => string): string {
  const kept = installId();
  if (kept) return kept;
  const id = newId();
  transact((tx) => writeInstallId(tx, id));
  return id;
}
