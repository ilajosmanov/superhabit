import { GoogleOneTapSignIn } from 'react-native-nitro-google-signin';
import { fromPromise } from 'xstate';

import { authClient, cookieTurn, TIMEOUT_MS } from './auth-client';
import {
  accountOf,
  clearToLocal,
  keepAccount,
  keepSignIn,
  markSignedOut,
  sessionNow,
} from './store';
import { syncTurn, unsent } from './sync';
import { account, LOCAL_ID } from '@/storage/account';

/**
 * At launch, once the app is up: asks the server for the session, which renews it (once a day) and brings
 * your name and photo up to date. `gone` only when the server answers that it no longer exists (signed out,
 * expired, the account deleted): the account is marked signed out (an anonymous one then goes back to
 * `local` at the next sync round). Offline or any failure is `unknown` and changes nothing; so is the
 * `local` placeholder without a cookie (no session to ask about). A session of another user than the kept
 * placeholder or anonymous one is taken over (`keepSignIn`, in the same turn as the answer): the app was
 * killed after the server answered a sign-in or Share, before the phone kept it. Never over a Google
 * account's data. Stopped (startup left `ready`), its request is aborted: an answer not yet in never
 * reaches the cookie, and one already being read writes it before a sign-in's call starts (`cookieTurn`).
 */
export const checkSession = fromPromise(async ({ signal }): Promise<'ok' | 'gone' | 'unknown'> => {
  const kept = account();
  if (!kept || (kept.id === LOCAL_ID && !(await authClient.getCookie()))) return 'unknown';
  const session = sessionNow();
  const fetchOptions = { signal: AbortSignal.any([signal, AbortSignal.timeout(TIMEOUT_MS)]) };
  const answer = await askSession(fetchOptions, () => !signal.aborted && sessionNow() === session);
  // Stopped after its answer was in, or a sign-in came since: the session is no longer this one.
  if (!answer || answer.error || signal.aborted) return 'unknown';
  if (!answer.data) {
    if (sessionNow() !== session || kept.id === LOCAL_ID) return 'unknown';
    markSignedOut();
    return 'gone';
  }
  const next = accountOf(answer.data.user);
  // Only ever your own name and photo, never another account's over this one's data.
  if (next.id !== account()?.id) return 'unknown';
  keepAccount(next);
  return 'ok';
});

/**
 * Asks the server whose session the cookie holds; null when the request never reached it or was aborted.
 * A user other than the kept placeholder or anonymous one (and `still` true) is taken over (`keepSignIn`,
 * whose failure throws): the app was killed after the server answered a sign-in or Share, before the phone
 * kept it. Never over a Google account's data. In sync's turn, then the cookie's, as sign-in runs, so the
 * folder never moves under an upload and the answer and its adopt go together.
 */
export const askSession = (fetchOptions?: { signal: AbortSignal }, still = () => true) =>
  syncTurn(() =>
    cookieTurn(async () => {
      const kept = account();
      // Better Auth's client throws when the request never reached the server, or was aborted.
      const got = await authClient.getSession({ fetchOptions }).catch(() => null);
      const user = got?.data?.user;
      if (user && kept?.anonymous && user.id !== kept.id && still()) {
        await keepSignIn(accountOf(user));
      }
      return got;
    }),
  );

/**
 * Ends the session with the server and Google, if they can be reached (20 s at most), in the cookie's turn:
 * a late answer would clear the cookie of a sign-in tapped right after.
 */
export const endSession = () =>
  cookieTurn(async () => {
    const results = await Promise.allSettled([authClient.signOut(), GoogleOneTapSignIn.signOut()]);
    for (const result of results) {
      if (result.status === 'rejected') console.warn('[account] sign-out failed', result.reason);
    }
  });

/**
 * You signed out on Profile, which sent what was waiting: the session ends with the server and Google,
 * then the database is cleared back to the `local` placeholder (`clearToLocal`). In that order: killed in
 * between, a cookie left behind would sign you back in at launch (`checkSession` takes it over). Only if
 * something is still unsent (the server had ended the session) is it all kept, marked signed out, for the
 * same account to send once it signs in again.
 */
// Offline, the server's session stays until it expires (a year), but nothing holds it: Better Auth's Expo
// plugin clears the phone's cookie before the sign-out call goes.
export const signOut = fromPromise(async () => {
  await endSession();
  if (unsent() > 0) markSignedOut();
  else await clearToLocal();
});
