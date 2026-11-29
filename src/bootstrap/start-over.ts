import { adopt } from '@/account/adopt';
import { call } from '@/account/call';
import { forgetAds, forgetVideoBackup } from '@/account/store';
import { forgetReport } from '@/coach/store';
import { syncTurn } from '@/account/sync';
import { queueAllLibrary } from '@/challenges/library';
import { account, LOCAL } from '@/storage/account';
import { transact } from '@/storage/changes';
import { forgetSharing } from '@/storage/consent';
import { outbox } from '@/storage/schema';
import { queueAllStreakEvents } from '@/streak/store';
import { queueAllWorkouts } from '@/workout/store';

function queueAgain(history: boolean) {
  transact((tx) => {
    tx.delete(outbox).run();
    forgetSharing(tx);
    forgetAds(tx);
    forgetVideoBackup(tx);
    forgetReport(tx);
    if (!history) return;
    queueAllLibrary(tx);
    queueAllWorkouts(tx);
    queueAllStreakEvents(tx);
  });
}

async function wasDeleted(id: string) {
  const answer = await call<{ deleted: boolean }>('/deleted', { method: 'POST', body: { id } });
  if (!answer) throw new Error('/deleted: no answer');
  return answer.deleted;
}

// shortcut: history kept here after a web deletion is queued again if the next account's session is lost
// too (SecureStore's key gone, the app's data kept); mark it phone-only if that is ever seen.
// shortcut: traces already in sent/ stay there and never reach the next account; share them again if the
// counter ever needs them.
export const startOver = () =>
  syncTurn(async () => {
    const kept = account();
    if (!kept?.anonymous || !kept.signedOut) return;
    queueAgain(!(await wasDeleted(kept.id)));
    await adopt(kept.id, LOCAL);
  });
