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

/** Kept while an adopt runs: a crash between moving the files and the database is finished at launch. */
const KEY = 'adopting';

/**
 * The phone's data becomes `to`'s: `documents/<from>/` (videos and traces) moves into `documents/<to>/`,
 * then one transaction keeps `to` and resets the pull, so on Pro the next sync pulls what `to` holds from
 * other phones. Challenges and outbox rows need nothing: a challenge is yours unless it is ours (`OURS`), and the
 * server stamps the session's user on what goes up. Runs in the folder's queue (`inAccountFolder`), behind a trace still
 * being written, so the folder never moves under it; nothing happens if `from` is no longer the kept
 * account by then.
 */
export const adopt = (from: string, to: Account) =>
  inAccountFolder(async () => {
    if (account()?.id !== from) return;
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
  });

/** At launch: an adopt cut short (the app was killed) runs again; moving the files is safe twice. */
export async function finishAdopting() {
  const value = db().select().from(settings).where(eq(settings.key, KEY)).get()?.value;
  if (typeof value !== 'object' || value === null || !('from' in value && 'to' in value)) return;
  if (typeof value.from === 'string') await adopt(value.from, readAccount(value.to));
}
