import { eq } from 'drizzle-orm';

import { db, type Transaction } from './database';
import { oneAtATime } from '@/lib/one-at-a-time';
import { settings } from './schema';

/**
 * Whose data the database holds: the `local` placeholder until Share or sign-in, then the server's user
 * (anonymous, or Google's). Kept after the server ends the session (`signedOut`): the data stays theirs
 * until someone signs in. The rules for keeping it are the account feature's (`account/store.ts`).
 */
export type Account = {
  id: string;
  name: string;
  image: string | null;
  signedOut?: boolean;
  /** Not signed in with Google: the `local` placeholder, or an anonymous user on the server. */
  anonymous?: boolean;
};

/** The account kept before Share or sign-in: nothing of it is on the server. */
export const LOCAL_ID = 'local';
export const LOCAL: Account = { id: LOCAL_ID, name: '', image: null, anonymous: true };

const KEY = 'account';

/** The account row; a live query on it keeps the shared snapshot's `you` current. */
export const accountRows = () => db().select().from(settings).where(eq(settings.key, KEY));

/** A kept account from its stored value. Unreadable is not "nobody": read as a first sign-in, it would clear the data. */
export function readAccount(value: unknown): Account {
  const fail = () => new Error('The kept account is unreadable');
  if (typeof value !== 'object' || value === null) throw fail();
  if (!('id' in value && 'name' in value && 'image' in value)) throw fail();
  const { id, name, image } = value;
  if (typeof id !== 'string' || typeof name !== 'string') throw fail();
  if (image !== null && typeof image !== 'string') throw fail();
  const signedOut = 'signedOut' in value && value.signedOut === true;
  const anonymous = 'anonymous' in value && value.anonymous === true;
  return { id, name, image, signedOut, anonymous };
}

/** The account kept on this phone; null only before startup keeps the placeholder. */
export function account(): Account | null {
  const row = accountRows().get();
  return row ? readAccount(row.value) : null;
}

/** Whose data this is: stamped on what is kept and naming the files' folder. */
export function userId() {
  const kept = account();
  if (!kept) throw new Error('Nothing is kept before startup');
  return kept.id;
}

/** Writes the kept account, in the caller's transaction. */
export function writeAccount(tx: Transaction, value: Account) {
  tx.insert(settings)
    .values({ key: KEY, value })
    .onConflictDoUpdate({ target: settings.key, set: { value } })
    .run();
}

/**
 * One job at a time in the account's folder: a trace write, moving traces between its folders, adopting
 * another account (which moves the folder), or clearing the phone. So the folder never moves or goes under a
 * write, and a write queued later finds the folder as the jobs before it left it. A job must not call it
 * again: it would wait for itself.
 */
export const inAccountFolder = oneAtATime();
