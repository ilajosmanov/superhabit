import { getNetworkStateAsync } from 'expo-network';
import { fromPromise } from 'xstate';

import { PHONE_DATE, today } from '@/lib/day';
import { authClient, TIMEOUT_MS } from './auth-client';
import { SERVER_URL, SessionGone } from './server';
import { markSignedOut, sessionNow } from './store';

export class Refused extends Error {
  status: number;
  body: unknown;
  override name = 'Refused';
  constructor(status: number, message: string, body: unknown = null) {
    super(message);
    this.status = status;
    this.body = body;
  }
}

export async function call<T>(
  path: string,
  init?: {
    method?: 'POST' | 'PUT' | 'DELETE';
    body?: object;
    timeout?: number;
    signal?: AbortSignal;
  },
): Promise<T | null> {
  const session = sessionNow();
  const signal =
    init?.signal && AbortSignal.any([init.signal, AbortSignal.timeout(init.timeout ?? TIMEOUT_MS)]);
  const { data, error } = await authClient.$fetch<T>(`${SERVER_URL}${path}`, {
    ...init,
    signal,
    headers: { [PHONE_DATE]: today() },
  });
  if (error?.status === 401) throw sessionEnded(session);
  if (error) throw new Refused(error.status, error.message ?? `${path}: ${error.status}`, error);
  return data;
}

export function sessionEnded(session: string) {
  if (session === sessionNow()) markSignedOut();
  return new SessionGone('the server no longer knows this session');
}

export type CallFailure = 'offline' | 'failed' | 'signedOut';

export const whyCallFailed = fromPromise<CallFailure, unknown>(async ({ input: error }) => {
  if (error instanceof SessionGone) return 'signedOut';
  return (await getNetworkStateAsync()).isInternetReachable === false ? 'offline' : 'failed';
});

export const thrown = ({ event }: { event: { type: string } }) =>
  'error' in event ? event.error : null;

export const FAILURE_TEXT: Record<CallFailure, string> = {
  offline: 'No internet. Connect and try again.',
  failed: "Couldn't reach RepRepGo. Try again.",
  signedOut: "You've been signed out. Sign in again; what isn't sent yet stays on this phone.",
};
