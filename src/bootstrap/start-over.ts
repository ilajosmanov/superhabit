import { adopt } from '@/account/adopt';
import { syncTurn } from '@/account/sync';
import { queueAllLibrary } from '@/challenges/library';
import { account, LOCAL } from '@/storage/account';
import { db } from '@/storage/database';
import { forgetSharing } from '@/storage/consent';
import { outbox } from '@/storage/schema';
import { queueAllStreakEvents } from '@/streak/store';
import { queueAllWorkouts } from '@/workout/store';

/**
 * The server holds none of this phone's data for the account it goes to next: its whole history is queued
 * again, so the next sync sends all of it, and the sharing answer, given as the old user, goes. Safe to
 * run twice.
 */
function queueAgain() {
  db().transaction((tx) => {
    tx.delete(outbox).run();
    // `storage/consent.ts`'s row: the answer was given as another user.
    forgetSharing(tx);
    // Oldest kind first, as the features queued them: challenges before their runs, runs before workouts.
    queueAllLibrary(tx);
    queueAllWorkouts(tx);
    queueAllStreakEvents(tx);
  });
}

/**
 * The server ended an anonymous user's session (deleted with its code on the web, or a year away): what it
 * held for them is gone. The phone goes back to the `local` placeholder with its whole history queued
 * again (`queueAgain`), so a later Share or Google sign-in sends all of it. Queued first: killed before the
 * adopt, the next round does it all again. In sync's turn, like the rounds and sign-in; nothing otherwise.
 */
// shortcut: traces already in sent/ stay there and never reach the next account; share them again if the
// counter ever needs them.
export const startOver = () =>
  syncTurn(async () => {
    const kept = account();
    if (!kept?.anonymous || !kept.signedOut) return;
    queueAgain();
    await adopt(kept.id, LOCAL);
  });
