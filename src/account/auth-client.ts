import { expoClient, getCookie } from '@better-auth/expo/client';
import { createAuthClient } from 'better-auth/client';
import { anonymousClient } from 'better-auth/client/plugins';
import * as Linking from 'expo-linking';
import * as SecureStore from 'expo-secure-store';
import { testLab } from 'reprepgo-test-lab';

import { oneAtATime } from '@/lib/one-at-a-time';
import { SERVER_URL } from './server';

const SCHEME = 'reprepgo';
const STORAGE_PREFIX = 'reprepgo';

export const appOrigin = () => Linking.createURL('', { scheme: SCHEME });

export const TIMEOUT_MS = 20_000;

const thisPhone = () => ({ keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY });

const offline: typeof fetch = () => Promise.reject(new TypeError('Network request failed'));

export const authClient = createAuthClient({
  baseURL: SERVER_URL,
  fetchOptions: { timeout: TIMEOUT_MS, ...(testLab && { customFetchImpl: offline }) },
  plugins: [
    expoClient({
      scheme: SCHEME,
      storagePrefix: STORAGE_PREFIX,
      storage: {
        ...SecureStore,
        setItem: (key, value) => SecureStore.setItem(key, value, thisPhone()),
        setItemAsync: (key, value) => SecureStore.setItemAsync(key, value, thisPhone()),
      },
      disableCache: true,
    }),
    anonymousClient(),
  ],
});

export const cookieTurn = oneAtATime();

// shortcut: reads the expo client's cookie by its internal key name, because its getCookie is async and a
// video source needs headers at once; use an exported sync reader if Better Auth adds one, and recheck on upgrades.
export const cookieNow = () => getCookie(SecureStore.getItem(`${STORAGE_PREFIX}_cookie`));
