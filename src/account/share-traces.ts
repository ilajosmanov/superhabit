import { File, type Directory } from 'expo-file-system';

import { authClient } from './auth-client';
import { sessionEnded } from './call';
import { hearAnswer, sharingNow } from './consent';
import { SERVER_URL } from './server';
import { sessionNow } from './store';
import { syncTurn } from './sync';
import { account } from '@/storage/account';
import { makeFolder, sentFolder, traceFolder, unreadFolder } from '@/storage/set-files';

async function move(file: File, to: Directory) {
  makeFolder(to);
  // A copy left there by a move cut short is the same file.
  await file.move(to, { overwrite: true });
}

/**
 * Shares the traces in `pending/` (recorded while sharing was on) whose workout has synced, one at a time,
 * while sharing is still on; each moves to `sent/`. One the server can't read moves to `unread/` instead of
 * blocking the rest; one whose workout the server hasn't taken yet (`synced`, the workout feature's rule)
 * waits for a later round. Throws when the server can't be reached, and `SessionGone` (the account marked
 * signed out, as `call` does) when it ended the session; what's left goes next time.
 */
export async function shareTraces(synced: (setId: string) => boolean) {
  const kept = account();
  const session = sessionNow();
  // No session to upload in: what's pending goes once you sign in or Share again.
  if (!kept || kept.signedOut) return;
  const owner = kept.id;
  // This account's folders, though another signs in while a file goes up.
  const [pending, sent, unread] = [traceFolder('pending'), sentFolder(), unreadFolder()];
  if (!pending.exists) return;
  for (const { name } of pending.list()) {
    if (!name.endsWith('.sht')) continue;
    // A turn per file, not per backlog: a sign-in waits for one upload, never merges the account under it.
    const stop = await syncTurn(async () => {
      const cookie = await authClient.getCookie();
      // Turned off, or signed out, meanwhile: checked last before the file goes. Signed out, a cookie here
      // may be another account's, signed in while it's asked whether to replace this one.
      if (!sharingNow() || account()?.id !== owner || account()?.signedOut) return true;
      const setId = name.slice(0, -'.sht'.length);
      if (!synced(setId)) return false;
      const file = new File(pending, name);
      const { status, body } = await file.upload(`${SERVER_URL}/traces/${setId}`, {
        httpMethod: 'PUT',
        headers: { cookie },
      });
      if (status === 204) await move(file, sent);
      else if (status === 413 || status === 422) {
        console.warn('[traces] the server could not read', setId, body);
        await move(file, unread);
      } else if (status === 401) throw sessionEnded(session);
      // The server has sharing off: withdrawn on another phone. This one stops sharing too.
      else if (status === 403) {
        await hearAnswer();
        return true;
      } else if (status !== 409) throw new Error(`traces: ${status} ${body}`);
      return false;
    });
    if (stop) return;
  }
}
