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
import { installId, writeInstallId } from '@/storage/install';
import { enqueue } from '@/storage/outbox';
import { outbox, settings } from '@/storage/schema';

const PAID = 'paid';

export type Plan = {
  id: 'yearly' | 'monthly';
  price: string;
  perMonth: string | null;
  trialDays: number | null;
};

export type Pro = {
  plan: Plan['id'] | null;
  trial: boolean;
  until: string | null;
  renews: boolean;
  manage: string | null;
};

export const isPaid = () => pro() !== null;

const savedPro = z.object({
  plan: z.enum(['yearly', 'monthly']).nullable(),
  trial: z.boolean(),
  until: z.string().nullable(),
  renews: z.boolean(),
  manage: z.string().nullable(),
});

export function pro(): Pro | null {
  const row = db().select().from(settings).where(eq(settings.key, PAID)).get();
  return row ? savedPro.parse(row.value) : null;
}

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

export function keepAccount(next: Account) {
  transact((tx) => writeAccount(tx, next));
}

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

export function replacing(next: Account): string | null {
  const kept = account();
  return kept && !kept.anonymous && kept.id !== next.id ? kept.name : null;
}

let signIns = 0;

export async function keepSignIn(next: Account) {
  await adopt(account()?.id ?? LOCAL_ID, next);
  signIns += 1;
}

export const sessionNow = () => `${account()?.id}:${signIns}`;

export function markSignedOut() {
  const kept = account();
  if (!kept) return;
  transact((tx) => writeAccount(tx, { ...kept, signedOut: true }));
}

function clear(install: string | null) {
  transact((tx) => {
    clearDatabase(tx);
    writeAccount(tx, LOCAL);
    if (install) writeInstallId(tx, install);
  });
}

export async function replaceAccount(next: Account) {
  await inAccountFolder(async () => clear(installId()));
  await keepSignIn(next);
}

export const forgetAccount = () =>
  inAccountFolder(async () => {
    const kept = account();
    try {
      if (kept) deleteAccountFiles(kept.id);
    } catch (error) {
      // shortcut: a folder that couldn't be deleted stays; sweep folders of deleted accounts if this is
      // ever seen in logs. The database still goes: kept, a deleted account's data would sync up again.
      console.warn('[account] could not delete the files', error);
    }
    clear(null);
  });

const queuedWithdrawal = and(eq(outbox.entity, 'consent'), eq(outbox.entityId, 'traces'));

export function keepSharing(answer: Sharing) {
  transact((tx) => writeSharing(tx, answer));
}

export function keepGrant(policyVersion: string) {
  transact((tx) => {
    writeSharing(tx, { traces: true, policyVersion });
    tx.delete(outbox).where(queuedWithdrawal).run();
  });
}

const withdrawal = (tx: Transaction, policyVersion: string) =>
  enqueue(tx, { entity: 'consent', entityId: 'traces', op: 'withdraw', data: { policyVersion } });

export function keepWithdrawal(policyVersion: string) {
  transact((tx) => {
    writeSharing(tx, { traces: false, policyVersion });
    withdrawal(tx, policyVersion);
  });
}

export const queueWithdrawal = (policyVersion: string) =>
  transact((tx) => withdrawal(tx, policyVersion));

export const withdrawalQueued = () =>
  db().select({ id: outbox.id }).from(outbox).where(queuedWithdrawal).get() !== undefined;

export const dropWithdrawal = () =>
  transact((tx) => tx.delete(outbox).where(queuedWithdrawal).run());
