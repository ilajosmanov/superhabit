import { afterAll, expect, it, vi } from 'vite-plus/test';

import { call } from './call';

const silent = await vi.hoisted(async () => {
  const { createServer } = await import('node:http');
  const server = createServer(() => {}).listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('no port');
  process.env.EXPO_PUBLIC_SERVER_URL = `http://127.0.0.1:${address.port}`;
  return server;
});
vi.mock('expo-constants', () => ({ default: {} }));
vi.mock('expo-network', () => ({}));
vi.mock('expo-secure-store', () => ({}));
vi.mock('expo-linking', () => ({ createURL: () => 'reprepgo://' }));
vi.mock('@better-auth/expo/client', () => ({
  expoClient: () => ({ id: 'expo' }),
  getCookie: () => '',
}));
vi.mock('./store', () => ({ sessionNow: () => 'me', markSignedOut: () => {} }));

afterAll(() => {
  silent.closeAllConnections();
  silent.close();
});

it('gives up on a server that never answers, also when the caller may abort the call', async () => {
  const asked = Date.now();
  const leaving = new AbortController();
  await expect(call('/coach/job/1', { signal: leaving.signal, timeout: 100 })).rejects.toThrow();
  expect(Date.now() - asked).toBeLessThan(2_000);
});
