import { expoClient } from '@better-auth/expo/client';
import { createAuthClient } from 'better-auth/client';
import { anonymousClient } from 'better-auth/client/plugins';
import * as Linking from 'expo-linking';
import * as SecureStore from 'expo-secure-store';

import { oneAtATime } from '@/lib/one-at-a-time';
import { SERVER_URL } from './server';

/** The app's link scheme, whose origin the server trusts (`expo-origin`). */
const SCHEME = 'reprepgo';

/**
 * The `expo-origin` header the Expo plugin sends with every call but an ID-token sign-in; one that carries
 * a cookie needs it too, or the server's origin check refuses it. Built as the plugin builds it.
 */
export const appOrigin = () => Linking.createURL('', { scheme: SCHEME });

/** How long a call waits for the server. */
export const TIMEOUT_MS = 20_000;

/** Better Auth's client: it keeps the session cookie in secure storage and sends it with each call. */
export const authClient = createAuthClient({
  baseURL: SERVER_URL,
  // React Native's HTTP client never times out: a stalled network would keep "Signing in…" up for good.
  // A call given its own `signal` loses this (Better Fetch's rule): it adds `AbortSignal.timeout` itself.
  fetchOptions: { timeout: TIMEOUT_MS },
  plugins: [
    expoClient({
      scheme: SCHEME,
      storagePrefix: 'reprepgo',
      storage: SecureStore,
      // The session's data lives in the database (storage/account.ts); only the cookie goes to the store.
      disableCache: true,
    }),
    anonymousClient(),
  ],
});

/**
 * The calls whose answer writes the session cookie (Better Auth's Expo plugin does, before the call
 * returns), one at a time: a sign-in's cookie goes in only after a session check's answer is done writing.
 */
export const cookieTurn = oneAtATime();
