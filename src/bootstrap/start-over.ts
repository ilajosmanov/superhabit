import { adopt } from '@/account/adopt';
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

function queueAgain() {
  transact((tx) => {
    tx.delete(outbox).run();
    forgetSharing(tx);
    forgetAds(tx);
    forgetVideoBackup(tx);
    forgetReport(tx);
    queueAllLibrary(tx);
    queueAllWorkouts(tx);
    queueAllStreakEvents(tx);
  });
}

// shortcut: traces already in sent/ stay there and never reach the next account; share them again if the
// counter ever needs them.
export const startOver = () =>
  syncTurn(async () => {
    const kept = account();
    if (!kept?.anonymous || !kept.signedOut) return;
    queueAgain();
    await adopt(kept.id, LOCAL);
  });
