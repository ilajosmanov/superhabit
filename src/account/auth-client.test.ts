import { afterAll, expect, it, vi } from 'vite-plus/test';

import { call } from './call';

const server = await vi.hoisted(async () => {
  const { createServer } = await import('node:http');
  const asked: string[] = [];
  const listening = createServer((request, response) => {
    asked.push(request.url ?? '');
    response.setHeader('content-type', 'application/json');
    response.end('{}');
  }).listen(0, '127.0.0.1');
  await new Promise((resolve) => listening.once('listening', resolve));
  const address = listening.address();
  if (!address || typeof address === 'string') throw new Error('no port');
  process.env.EXPO_PUBLIC_SERVER_URL = `http://127.0.0.1:${address.port}`;
  return { listening, asked };
});
vi.mock('reprepgo-test-lab', () => ({ testLab: true }));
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
  server.listening.closeAllConnections();
  server.listening.close();
});

it("Play's pre-launch robots never reach our server", async () => {
  await expect(call('/me')).rejects.toThrow();
  expect(server.asked).toEqual([]);
});
