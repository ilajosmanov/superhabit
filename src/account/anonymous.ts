import { authClient, cookieTurn } from './auth-client';
import { accountOf, keepSignIn } from './store';
import { account, LOCAL_ID } from '@/storage/account';

/** A new anonymous user on the server; its session cookie is kept before this returns. */
async function signInAnonymously() {
  const { data, error } = await authClient.signIn.anonymous();
  if (error || !data) throw new Error(error?.message ?? 'no session');
  return data.user;
}

/**
 * Share before signing in: the `local` placeholder becomes an anonymous user on the server, which the
 * outbox and traces then sync to (`keepSynced` starts when the kept account changes). A session the cookie
 * already holds is taken instead of a new one: the app was killed after the server answered last time,
 * before the phone kept it. In the cookie's turn, answer and adopt together, and only while the account is
 * still `local` once its turn comes (a sign-in may have gone first). Throws when offline or refused.
 */
export const becomeAnonymous = () =>
  cookieTurn(async () => {
    if (account()?.id !== LOCAL_ID) return;
    const { data, error } = await authClient.getSession();
    // Unsure whose the cookie is: a new user now could replace a sign-in the server already answered.
    if (error) throw new Error(error.message ?? 'session unknown');
    await keepSignIn(accountOf(data?.user ?? (await signInAnonymously())));
  });
