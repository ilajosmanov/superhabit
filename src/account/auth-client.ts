import { expoClient } from '@better-auth/expo/client';
import { createAuthClient } from 'better-auth/client';
import { anonymousClient } from 'better-auth/client/plugins';
import * as Linking from 'expo-linking';
import * as SecureStore from 'expo-secure-store';

import { oneAtATime } from '@/lib/one-at-a-time';
import { SERVER_URL } from './server';

const SCHEME = 'reprepgo';

export const appOrigin = () => Linking.createURL('', { scheme: SCHEME });

export const TIMEOUT_MS = 20_000;

export const authClient = createAuthClient({
  baseURL: SERVER_URL,
  fetchOptions: { timeout: TIMEOUT_MS },
  plugins: [
    expoClient({
      scheme: SCHEME,
      storagePrefix: 'reprepgo',
      storage: SecureStore,
      disableCache: true,
    }),
    anonymousClient(),
  ],
});

export const cookieTurn = oneAtATime();
