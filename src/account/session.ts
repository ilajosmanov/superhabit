import { GoogleOneTapSignIn } from 'react-native-nitro-google-signin';
import { fromPromise } from 'xstate';

import { authClient, cookieTurn, TIMEOUT_MS } from './auth-client';
import { accountOf, keepAccount, keepSignIn, markSignedOut, sessionNow } from './store';
import { syncTurn } from './sync';
import { account, LOCAL_ID } from '@/storage/account';
import { warn } from '@/lib/log';

export const checkSession = fromPromise(async ({ signal }): Promise<'ok' | 'gone' | 'unknown'> => {
  const kept = account();
  if (!kept || (kept.id === LOCAL_ID && !(await authClient.getCookie()))) return 'unknown';
  const session = sessionNow();
  const fetchOptions = { signal: AbortSignal.any([signal, AbortSignal.timeout(TIMEOUT_MS)]) };
  const answer = await askSession(fetchOptions, () => !signal.aborted && sessionNow() === session);
  if (!answer || answer.error || signal.aborted) return 'unknown';
  if (!answer.data) {
    if (sessionNow() !== session || kept.id === LOCAL_ID) return 'unknown';
    markSignedOut();
    return 'gone';
  }
  const next = accountOf(answer.data.user);
  if (next.id !== account()?.id) return 'unknown';
  keepAccount(next);
  return 'ok';
});

export const askSession = (fetchOptions?: { signal: AbortSignal }, still = () => true) =>
  syncTurn(() =>
    cookieTurn(async () => {
      const kept = account();
      const got = await authClient.getSession({ fetchOptions }).catch(() => null);
      const user = got?.data?.user;
      if (user && kept?.anonymous && user.id !== kept.id && still()) {
        await keepSignIn(accountOf(user));
      }
      return got;
    }),
  );

export const endSession = () =>
  cookieTurn(async () => {
    const results = await Promise.allSettled([authClient.signOut(), GoogleOneTapSignIn.signOut()]);
    for (const result of results) {
      if (result.status === 'rejected') warn('account', 'sign-out failed', result.reason);
    }
  });

export const signOut = fromPromise(async () => {
  await endSession();
  markSignedOut();
});
