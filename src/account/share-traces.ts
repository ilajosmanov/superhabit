import { File, type Directory } from 'expo-file-system';

import { authClient } from './auth-client';
import { sessionEnded } from './call';
import { hearAnswer, sharingNow } from './consent';
import { SERVER_URL } from './server';
import { consentQueued, cookieCrossed, sessionNow } from './store';
import { syncTurn } from './sync';
import { account } from '@/storage/account';
import { makeFolder, sentFolder, traceFolder, unreadFolder } from '@/storage/set-files';
import { warn } from '@/lib/log';

async function move(file: File, to: Directory) {
  makeFolder(to);
  await file.move(to, { overwrite: true });
}

export async function shareTraces(synced: (setId: string) => boolean) {
  const kept = account();
  const session = sessionNow();
  if (!kept || kept.signedOut) return;
  const owner = kept.id;
  const [pending, sent, unread] = [traceFolder('pending'), sentFolder(), unreadFolder()];
  if (!pending.exists) return;
  for (const { name } of pending.list()) {
    if (!name.endsWith('.sht')) continue;
    const stop = await syncTurn(async () => {
      const cookie = await authClient.getCookie();
      if (
        cookieCrossed() ||
        consentQueued('traces') ||
        !sharingNow() ||
        account()?.id !== owner ||
        account()?.signedOut
      )
        return true;
      const setId = name.slice(0, -'.sht'.length);
      if (!synced(setId)) return false;
      const file = new File(pending, name);
      const { status, body } = await file.upload(`${SERVER_URL}/traces/${setId}`, {
        httpMethod: 'PUT',
        headers: { cookie },
      });
      if (status === 204) await move(file, sent);
      else if (status === 413 || status === 422) {
        warn('traces', 'the server could not read a trace', undefined, {
          set_id: setId,
          status,
          body: String(body),
        });
        await move(file, unread);
      } else if (status === 401) throw sessionEnded(session);
      else if (status === 403) {
        await hearAnswer();
        return true;
      } else if (status !== 409) throw new Error(`traces: ${status} ${body}`);
      return false;
    });
    if (stop) return;
  }
}
