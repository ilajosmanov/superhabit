import { eq } from 'drizzle-orm';

import {
  account,
  inAccountFolder,
  readAccount,
  writeAccount,
  type Account,
} from '@/storage/account';
import { transact } from '@/storage/changes';
import { db } from '@/storage/database';
import { moveAccountFiles } from '@/storage/set-files';
import { settings, syncCursors } from '@/storage/schema';

const KEY = 'adopting';

export const adopt = (from: string, to: Account, adopted = () => {}) =>
  inAccountFolder(async () => {
    if (account()?.id !== from) return adopted();
    transact((tx) =>
      tx
        .insert(settings)
        .values({ key: KEY, value: { from, to } })
        .onConflictDoUpdate({ target: settings.key, set: { value: { from, to } } })
        .run(),
    );
    if (from !== to.id) await moveAccountFiles(from, to.id);
    transact((tx) => {
      writeAccount(tx, to);
      tx.delete(syncCursors).run();
      tx.delete(settings).where(eq(settings.key, KEY)).run();
    });
    adopted();
  });

export async function finishAdopting() {
  const value = db().select().from(settings).where(eq(settings.key, KEY)).get()?.value;
  if (typeof value !== 'object' || value === null || !('from' in value && 'to' in value)) return;
  if (typeof value.from === 'string') await adopt(value.from, readAccount(value.to));
}
