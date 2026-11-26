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
import {
  accountOf,
  crossCookie,
  keepSignIn,
  markSignedOut,
  replacing,
  uncrossCookie,
} from './store';
import { syncTurn } from './sync';
import { account, LOCAL_ID, type Account } from '@/storage/account';
import { warn } from '@/lib/log';

export type SignInError = 'offline' | 'failed' | null;

type Asking = { next: Account; replacing: string };

async function mergeable(): Promise<'merge' | 'takenOver'> {
  const kept = account();
  if (!kept?.anonymous || kept.id === LOCAL_ID) return 'merge';
  if (!kept.signedOut) {
    const { data, error } = await authClient.getSession();
    if (error) throw new Error(error.message ?? 'session unknown');
    if (!data) return gone();
    if (data.user.id === kept.id) return 'merge';
    const next = accountOf(data.user);
    await keepSignIn(next);
    return next.anonymous ? 'merge' : 'takenOver';
  }
  return gone();
}

function gone(): never {
  markSignedOut();
  throw new Error('The anonymous user is gone: start over first');
}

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
      crossCookie();
      const { data, error } = await authClient.signIn
        .social({
          provider: 'google',
          idToken: { token },
          fetchOptions: { headers: cookie ? { cookie, 'expo-origin': appOrigin() } : {} },
        })
        .catch((thrown: unknown) => {
          uncrossCookie();
          throw thrown;
        });
      if (error || !data || !('user' in data)) {
        uncrossCookie();
        throw new Error(error?.message ?? 'no session');
      }
      const next = accountOf(data.user);
      const theirs = replacing(next);
      if (theirs !== null) return { next, replacing: theirs };
      await keepSignIn(next);
      return 'kept' as const;
    }),
  );
}

const signingIn = fromPromise(() => signInWithGoogle());
const reachable = fromPromise(async () => (await getNetworkStateAsync()).isInternetReachable);
const forgetting = fromPromise(() => endSession().finally(uncrossCookie));

export const signIn = setup<
  {
    error: SignInError;
    asking: Asking | null;
  },
  { type: 'press' } | { type: 'replace' } | { type: 'keepTheirs' },
  { signingIn: typeof signingIn; reachable: typeof reachable; forgetting: typeof forgetting },
  {},
  { replace: undefined }
>({
  actors: { signingIn, reachable, forgetting },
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
          actions: ({ event }) => warn('sign-in', 'Google sign-in failed', event.error),
        },
      },
    },
    asking: {
      on: {
        replace: { target: 'done', actions: 'replace' },
        keepTheirs: 'forgetting',
      },
    },
    forgetting: {
      invoke: { src: 'forgetting', onDone: 'idle', onError: 'idle' },
    },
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
