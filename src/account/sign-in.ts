import { getNetworkStateAsync } from 'expo-network';
import {
  GoogleOneTapSignIn,
  isNoSavedCredentialFoundResponse,
  isSuccessResponse,
} from 'react-native-nitro-google-signin';
import { assign, fromPromise, setup } from 'xstate';

import { appOrigin, authClient, cookieTurn } from './auth-client';
import { endSession } from './session';
import { GOOGLE_IOS_CLIENT_ID, GOOGLE_WEB_CLIENT_ID } from './server';
import { accountOf, keepSignIn, markSignedOut, replacing } from './store';
import { syncTurn } from './sync';
import { account, LOCAL_ID, type Account } from '@/storage/account';

/** Why the last try didn't sign in; null when nothing went wrong (or you closed Google's sheet). */
export type SignInError = 'offline' | 'failed' | null;

/** Signed in on the server, not kept yet: whose data keeping it would remove. */
type Asking = { next: Account; replacing: string };

/**
 * An anonymous user's rows are merged into Google's only while the server still has it and the cookie is
 * still its (another user's session in the cookie is taken over instead). One it no longer has
 * (deleted with its code, or a year away) is marked signed out and the try fails: the next sync round takes
 * the phone back to `local` with its whole history queued (`bootstrap/start-over.ts`), and signing in again
 * sends all of it.
 */
async function mergeable(): Promise<'merge' | 'takenOver'> {
  const kept = account();
  if (!kept?.anonymous || kept.id === LOCAL_ID) return 'merge';
  if (!kept.signedOut) {
    const { data, error } = await authClient.getSession();
    if (error) throw new Error(error.message ?? 'session unknown');
    if (!data) return gone();
    if (data.user.id === kept.id) return 'merge';
    // Another user's session (the app was killed after the server answered a sign-in or Share): kept first.
    // A Google one ends this try, since the card goes once the account is Google (sign out to switch); an
    // anonymous one is merged as usual.
    const next = accountOf(data.user);
    await keepSignIn(next);
    return next.anonymous ? 'merge' : 'takenOver';
  }
  return gone();
}

/** The server no longer has the anonymous user: marked signed out, for the next round to start over. */
function gone(): never {
  markSignedOut();
  throw new Error('The anonymous user is gone: start over first');
}

/**
 * Google's own sheet picks the account (a saved one first, then any on the phone); the server checks its ID
 * token and starts a session, then the phone's data becomes the account's (`keepSignIn`). An anonymous
 * user's cookie goes with the token (the Expo plugin sends none with one), so the server merges its rows
 * into the account. In sync's turn: no round lands between the merge and the phone adopting it. Another
 * Google account's data on this phone is not kept but asked about (`replacing`); `cancelled` when you
 * closed the sheet.
 */
async function signInWithGoogle(): Promise<'kept' | 'cancelled' | Asking> {
  GoogleOneTapSignIn.configure({
    webClientId: GOOGLE_WEB_CLIENT_ID,
    iosClientId: GOOGLE_IOS_CLIENT_ID,
  });
  let picked = await GoogleOneTapSignIn.signIn();
  if (isNoSavedCredentialFoundResponse(picked)) picked = await GoogleOneTapSignIn.createAccount();
  if (isNoSavedCredentialFoundResponse(picked)) {
    picked = await GoogleOneTapSignIn.presentExplicitSignIn();
  }
  if (!isSuccessResponse(picked)) return 'cancelled';
  const token = picked.data.idToken;
  return syncTurn(() =>
    cookieTurn(async () => {
      if ((await mergeable()) === 'takenOver') return 'kept' as const;
      const cookie = await authClient.getCookie();
      const { data, error } = await authClient.signIn.social({
        provider: 'google',
        idToken: { token },
        // With a cookie, the server checks the origin too.
        fetchOptions: { headers: cookie ? { cookie, 'expo-origin': appOrigin() } : {} },
      });
      if (error || !data || !('user' in data)) throw new Error(error?.message ?? 'no session');
      const next = accountOf(data.user);
      const theirs = replacing(next);
      if (theirs !== null) return { next, replacing: theirs };
      // In the same turn as the answer: nothing else signs in between the server's merge and this.
      await keepSignIn(next);
      return 'kept' as const;
    }),
  );
}

const signingIn = fromPromise(() => signInWithGoogle());
const reachable = fromPromise(async () => (await getNetworkStateAsync()).isInternetReachable);
const forgetting = fromPromise(() => endSession());

/**
 * Profile's and League's Google button: one try at a time; done once the account is kept. Signing in keeps
 * whatever this phone holds as the account's, except another Google account's data: that asks first, since
 * nothing else has it until sync. Sign in hands the new account to startup (`replace`, provided by the
 * screen), which clears their data and starts again; Keep them ends the new session.
 */
// Positional generics (no type assertions allowed): context, events, actors.
export const signIn = setup<
  {
    error: SignInError;
    /** Signed in on the server, waiting for your answer; only while asking. */
    asking: Asking | null;
  },
  { type: 'press' } | { type: 'replace' } | { type: 'keepTheirs' },
  { signingIn: typeof signingIn; reachable: typeof reachable; forgetting: typeof forgetting },
  {},
  { replace: undefined }
>({
  actors: { signingIn, reachable, forgetting },
  // Provided by the screen: startup takes it from here.
  actions: { replace: () => {} },
}).createMachine({
  context: { error: null, asking: null },
  initial: 'idle',
  states: {
    idle: {
      entry: assign({ asking: null }),
      on: { press: { target: 'signingIn', actions: assign({ error: null }) } },
    },
    signingIn: {
      invoke: {
        src: 'signingIn',
        onDone: [
          { guard: ({ event }) => event.output === 'cancelled', target: 'idle' },
          { guard: ({ event }) => event.output === 'kept', target: 'done' },
          {
            target: 'asking',
            actions: assign({
              asking: ({ event }) => (typeof event.output === 'object' ? event.output : null),
            }),
          },
        ],
        onError: {
          target: 'failing',
          actions: ({ event }) => console.warn('[sign-in]', event.error),
        },
      },
    },
    asking: {
      on: {
        replace: { target: 'done', actions: 'replace' },
        keepTheirs: 'forgetting',
      },
    },
    // Keep them: the new session ends; their data stays as it was.
    forgetting: {
      invoke: { src: 'forgetting', onDone: 'idle', onError: 'idle' },
    },
    // Says why: no internet, or anything else.
    failing: {
      invoke: {
        src: 'reachable',
        onDone: {
          target: 'idle',
          actions: assign({
            error: ({ event }) => (event.output === false ? 'offline' : 'failed'),
          }),
        },
        onError: { target: 'idle', actions: assign({ error: 'failed' }) },
      },
    },
    done: { type: 'final' },
  },
});
