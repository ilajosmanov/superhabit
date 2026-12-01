import { eq } from 'drizzle-orm';

import { db, type Transaction } from './database';
import { oneAtATime } from '@/lib/one-at-a-time';
import { settings } from './schema';

export type Account = {
  id: string;
  name: string;
  image: string | null;
  email?: string;
  signedOut?: boolean;
  anonymous?: boolean;
};

export const LOCAL_ID = 'local';
export const LOCAL: Account = { id: LOCAL_ID, name: '', image: null, anonymous: true };

const KEY = 'account';

const accountRows = () => db().select().from(settings).where(eq(settings.key, KEY));

export function readAccount(value: unknown): Account {
  const fail = () => new Error('The kept account is unreadable');
  if (typeof value !== 'object' || value === null) throw fail();
  if (!('id' in value && 'name' in value && 'image' in value)) throw fail();
  const { id, name, image } = value;
  if (typeof id !== 'string' || typeof name !== 'string') throw fail();
  if (image !== null && typeof image !== 'string') throw fail();
  const signedOut = 'signedOut' in value && value.signedOut === true;
  const anonymous = 'anonymous' in value && value.anonymous === true;
  const email = 'email' in value && typeof value.email === 'string' ? value.email : undefined;
  return { id, name, image, ...(email ? { email } : {}), signedOut, anonymous };
}

export function account(): Account | null {
  const row = accountRows().get();
  return row ? readAccount(row.value) : null;
}

export function userId() {
  const kept = account();
  if (!kept) throw new Error('Nothing is kept before startup');
  return kept.id;
}

export function writeAccount(tx: Transaction, value: Account) {
  tx.insert(settings)
    .values({ key: KEY, value })
    .onConflictDoUpdate({ target: settings.key, set: { value } })
    .run();
}

export const inAccountFolder = oneAtATime();
