import { and, eq } from 'drizzle-orm';
import { z } from 'zod';

import { adopt } from './adopt';
import {
  account,
  inAccountFolder,
  LOCAL,
  LOCAL_ID,
  writeAccount,
  type Account,
} from '@/storage/account';
import { deleteAccountFiles } from '@/storage/set-files';
import { live, transact } from '@/storage/changes';
import { clearDatabase } from '@/storage/clear';
import { sharing, writeSharing, type Sharing } from '@/storage/consent';
import { db, type Transaction } from '@/storage/database';
import { enqueue } from '@/storage/outbox';
import { outbox, runs, settings, workouts } from '@/storage/schema';

const PAID = 'paid';

/** Shared with the SDK boundary, so the entitlement and offering contracts have no import cycle. */
export type Plan = {
  id: 'yearly' | 'monthly';
  price: string;
  perMonth: string | null;
  trialDays: number | null;
};

export type Pro = {
  plan: Plan['id'] | null;
  trial: boolean;
  /** ISO date-time: the trial or subscription period ends here; null for lifetime access. */
  until: string | null;
  renews: boolean;
  manage: string | null;
};

/**
 * Whether you pay (Monetization Plan). The one switch every paid feature reads: screens through
 * `useAccount().paid`, the freeze writer through `isPaid()`. What it unlocks:
 * - streak freezes: earned only when paid (`streak/streak.ts`, `streak/store.ts`);
 * - complex challenges (more than one exercise or part, or a ladder; ours retuned don't count):
 *   `FREE_COMPLEX_CHALLENGES` at a time free, unlimited paid (`countsToLimit` in `challenges/builder.ts`;
 *   see `complex-limit.tsx`);
 * - shared clips without a watermark: not built (`shareTake` in `challenges/components/session-viewer.tsx`);
 * - the skeleton drawn over a replayed video: not built.
 * RevenueCat keeps this phone's copy of the `reprepgo_pro` entitlement; startup and offline reads use that copy.
 * shortcut: no server-side entitlement check yet; add a RevenueCat webhook to the Worker when the server
 * needs to know.
 */
export const isPaid = () => pro() !== null;

const savedPro = z.object({
  plan: z.enum(['yearly', 'monthly']).nullable(),
  trial: z.boolean(),
  until: z.string().nullable(),
  renews: z.boolean(),
  manage: z.string().nullable(),
});

/** The SDK's kept entitlement, independent of whether its product is in the current offering. */
export function pro(): Pro | null {
  const row = db().select().from(settings).where(eq(settings.key, PAID)).get();
  return row ? savedPro.parse(row.value) : null;
}

/** Keeps the phone's copy before returning, so every existing paid reader sees it immediately. */
export function keepPro(next: Pro | null): void {
  if (JSON.stringify(pro()) === JSON.stringify(next)) return;
  transact((tx) => {
    if (next)
      tx.insert(settings)
        .values({ key: PAID, value: next })
        .onConflictDoUpdate({ target: settings.key, set: { value: next } })
        .run();
    else tx.delete(settings).where(eq(settings.key, PAID)).run();
  });
}

/**
 * The kept account, sharing answer and Pro entitlement for the screens (`AccountProvider`).
 * Each write to `settings` refreshes the snapshot before it returns.
 */
export const accountSnapshot = live<{
  account: Account | null;
  sharing: Sharing | null;
  paid: boolean;
  pro: Pro | null;
}>((was, { tables }) => {
  if (was && !tables.includes('settings')) return was;
  const details = pro();
  return { account: account(), sharing: sharing(), paid: details !== null, pro: details };
});

/** The kept account's name and photo as the server has them now (the session check), same id. */
export function keepAccount(next: Account) {
  transact((tx) => writeAccount(tx, next));
}

/** The account a server user is kept as. */
export const accountOf = (user: {
  id: string;
  name: string;
  image?: string | null;
  isAnonymous?: boolean | null;
}): Account => ({
  id: user.id,
  name: user.name,
  image: user.image ?? null,
  anonymous: user.isAnonymous === true,
});

/**
 * Whose data signing in as `next` would remove (their name): null unless another Google account's
 * workouts or runs are here (a challenge you made is always joined). Asked about first: until sync, this
 * phone has the only copy.
 */
export function replacing(next: Account): string | null {
  const kept = account();
  if (!kept || kept.anonymous || kept.id === next.id) return null;
  const d = db();
  const theirs =
    d.select({ id: workouts.id }).from(workouts).limit(1).all().length > 0 ||
    d.select({ id: runs.id }).from(runs).limit(1).all().length > 0;
  return theirs ? kept.name : null;
}

/** Sign-ins kept since launch. Calls don't outlive the app, so memory is enough. */
let signIns = 0;

/**
 * Signed in (Google, or Share's anonymous user): the phone's data (the placeholder's, an anonymous user's,
 * or the same account's signed out) becomes the account's (`adopt`), and calls made before no longer speak
 * for its session. Another Google account's data is never handed over: sign-in asks first (`replacing`)
 * and clears it (`clearToLocal`).
 */
export async function keepSignIn(next: Account) {
  await adopt(account()?.id ?? LOCAL_ID, next);
  signIns += 1;
}

/**
 * Which session a call is made in: the account, and the sign-in it came from. Read before the call; a
 * 401 marks signed out only while it is still this one (`sessionEnded`).
 */
export const sessionNow = () => `${account()?.id}:${signIns}`;

/** The server ended the session. The account stays, so its data does too, and what's unsent waits. */
export function markSignedOut() {
  const kept = account();
  if (!kept) return;
  transact((tx) => writeAccount(tx, { ...kept, signedOut: true }));
}

function clear() {
  transact((tx) => {
    clearDatabase(tx);
    writeAccount(tx, LOCAL);
  });
}

/**
 * You signed out (Profile sent what was waiting first), or another Google account replaces this one: the
 * database is cleared back to the `local` placeholder, so the app goes on as on a first launch. Files stay
 * in the account's folder. In the folder's turn: a trace still being written lands there first.
 */
export const clearToLocal = () => inAccountFolder(async () => clear());

/**
 * Another Google account signed in over this one's data, and you chose Sign in: their data goes from the
 * phone (their folder stays, for their next sign-in), then the new account is kept. Startup runs it, then
 * starts again from `identifying`, so our challenges are added back.
 */
export async function replaceAccount(next: Account) {
  await clearToLocal();
  await keepSignIn(next);
}

/**
 * The account was deleted on the server, or you deleted a phone-only one: everything of it goes from this
 * phone, its folder of videos and traces and the database, back to the `local` placeholder. In the folder's
 * turn, so a trace still being written lands before the folder goes, not after.
 */
export const forgetAccount = () =>
  inAccountFolder(async () => {
    const kept = account();
    // The folder first: once the account row is gone, nothing would know whose folder it was.
    try {
      if (kept) deleteAccountFiles(kept.id);
    } catch (error) {
      // shortcut: a folder that couldn't be deleted stays; sweep folders of deleted accounts if this is
      // ever seen in logs. The database still goes: kept, a deleted account's data would sync up again.
      console.warn('[account] could not delete the files', error);
    }
    clear();
  });

/** A withdrawal of sharing the server hasn't heard yet. */
const queuedWithdrawal = and(eq(outbox.entity, 'consent'), eq(outbox.entityId, 'traces'));

/** Keeps your answer to sharing on this phone. */
export function keepSharing(answer: Sharing) {
  transact((tx) => writeSharing(tx, answer));
}

/** A yes the server took, kept here; a withdrawal still queued goes with it, or it would undo the yes. */
export function keepGrant(policyVersion: string) {
  transact((tx) => {
    writeSharing(tx, { traces: true, policyVersion });
    tx.delete(outbox).where(queuedWithdrawal).run();
  });
}

const withdrawal = (tx: Transaction, policyVersion: string) =>
  enqueue(tx, { entity: 'consent', entityId: 'traces', op: 'withdraw', data: { policyVersion } });

/** A no, and its withdrawal queued for the server: kept or lost together. */
export function keepWithdrawal(policyVersion: string) {
  transact((tx) => {
    writeSharing(tx, { traces: false, policyVersion });
    withdrawal(tx, policyVersion);
  });
}

/** Only the withdrawal: a yes the server took after a newer decision; that one keeps the answer. */
export const queueWithdrawal = (policyVersion: string) =>
  transact((tx) => withdrawal(tx, policyVersion));

/** Whether a withdrawal waits for the server. */
export const withdrawalQueued = () =>
  db().select({ id: outbox.id }).from(outbox).where(queuedWithdrawal).get() !== undefined;

/** The server heard the withdrawal. */
export const dropWithdrawal = () =>
  transact((tx) => tx.delete(outbox).where(queuedWithdrawal).run());
