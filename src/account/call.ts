import { getNetworkStateAsync } from 'expo-network';
import { fromPromise } from 'xstate';
import { t } from 'i18next';

import { authClient } from './auth-client';
import { SERVER_URL, SessionGone } from './server';
import { markSignedOut, sessionNow } from './store';

export class Refused extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export async function call<T>(
  path: string,
  init?: { method?: 'POST' | 'PUT' | 'DELETE'; body?: object; timeout?: number },
): Promise<T | null> {
  const session = sessionNow();
  const { data, error } = await authClient.$fetch<T>(`${SERVER_URL}${path}`, init);
  if (error?.status === 401) throw sessionEnded(session);
  if (error) throw new Refused(error.status, error.message ?? `${path}: ${error.status}`);
  return data;
}

export function sessionEnded(session: string) {
  if (session === sessionNow()) markSignedOut();
  return new SessionGone();
}

export type CallFailure = 'offline' | 'failed' | 'signedOut';

export const whyCallFailed = fromPromise<CallFailure, unknown>(async ({ input: error }) => {
  if (error instanceof SessionGone) return 'signedOut';
  return (await getNetworkStateAsync()).isInternetReachable === false ? 'offline' : 'failed';
});

export const thrown = ({ event }: { event: { type: string } }) =>
  'error' in event ? event.error : null;

export const failureText = (failure: CallFailure) => t(`failure.${failure}`);
