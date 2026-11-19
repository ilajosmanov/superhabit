import { readdirSync, readFileSync } from 'node:fs';
import { getPlatformProxy } from 'wrangler';
import { afterAll, vi } from 'vite-plus/test';

import worker from '../index';

// Each test file that imports this gets its own Worker against a real local D1 (wrangler's own, in memory), migrated from the committed files. Google's
// ID tokens are signed here with a test key, served where Google serves its keys; nothing leaves the machine.
const server = new URL('../..', import.meta.url).pathname;
const proxy = await getPlatformProxy<Env>({
  configPath: `${server}wrangler.jsonc`,
  envFiles: [],
  persist: false,
  remoteBindings: false,
});
export const env = {
  ...proxy.env,
  BETTER_AUTH_SECRET: 'a test secret, long enough for Better Auth',
  GOOGLE_CLIENT_SECRET: '-',
  REVENUECAT_SECRET_KEY: 'sk_test',
};

for (const folder of readdirSync(`${server}migrations`).sort()) {
  const file = readFileSync(`${server}migrations/${folder}/migration.sql`, 'utf8');
  const statements = file.split('--> statement-breakpoint').filter((s) => s.trim());
  await env.DB.batch(statements.map((s) => env.DB.prepare(s)));
}
afterAll(() => proxy.dispose());

const keys = await crypto.subtle.generateKey(
  {
    name: 'RSASSA-PKCS1-v1_5',
    modulusLength: 2048,
    publicExponent: new Uint8Array([1, 0, 1]),
    hash: 'SHA-256',
  },
  true,
  ['sign', 'verify'],
);
if (!('privateKey' in keys)) throw new Error('expected a key pair');
const { privateKey, publicKey } = keys;
const jwk = await crypto.subtle.exportKey('jwk', publicKey);
if (jwk instanceof ArrayBuffer) throw new Error('expected a JWK');
const { n, e } = jwk;
const certs = { keys: [{ kty: 'RSA', n, e, kid: 'test', alg: 'RS256', use: 'sig' }] };
const urlOf = (input: RequestInfo | URL) =>
  typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
/**
 * RevenueCat, faked: whom it was asked about, and each customer's Pro until when (ms; `null`: no end). Anyone
 * not listed is on Pro with no end, so tests that pull needn't care; `'none'`: never bought; `'down'`: it fails.
 */
export const revenuecat: {
  asked: string[];
  customers: Map<string, number | null | 'none' | 'down'>;
} = {
  asked: [],
  customers: new Map(),
};
const ENTITLEMENTS =
  /^https:\/\/api\.revenuecat\.com\/v2\/projects\/proj0a686f8f\/customers\/([^/]+)\/active_entitlements$/;
// Anything else the Worker fetched would reach the network: it fails the test instead.
vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
  if (urlOf(input) === 'https://www.googleapis.com/oauth2/v3/certs') return Response.json(certs);
  const customer = ENTITLEMENTS.exec(urlOf(input))?.[1];
  if (customer && new Headers(init?.headers).get('authorization') === 'Bearer sk_test') {
    const id = decodeURIComponent(customer);
    revenuecat.asked.push(id);
    const until = revenuecat.customers.has(id) ? revenuecat.customers.get(id) : null;
    if (until === 'none') return Response.json({ type: 'resource_missing' }, { status: 404 });
    if (until === 'down') return new Response('unavailable', { status: 503 });
    const items =
      until === undefined || (until !== null && until <= Date.now())
        ? []
        : [{ object: 'customer.active_entitlement', entitlement_id: 'entl1', expires_at: until }];
    return Response.json({ object: 'list', items, next_page: null, url: '' });
  }
  throw new Error(`unexpected fetch: ${urlOf(input)}`);
});

type Person = { sub: string; email: string; name: string };
export const ann: Person = { sub: 'google-ann', email: 'ann@example.com', name: 'Ann Lee' };
export const bob: Person = { sub: 'google-bob', email: 'bob@example.com', name: 'Bob Day' };
export const carl: Person = { sub: 'google-carl', email: 'carl@example.com', name: 'Carl Ito' };
export const dee: Person = { sub: 'google-dee', email: 'dee@example.com', name: 'Dee Roy' };

const base64url = (bytes: Uint8Array) => Buffer.from(bytes).toString('base64url');
const json64 = (value: object) => base64url(new TextEncoder().encode(JSON.stringify(value)));

/** What Google's sign-in hands the phone: an ID token for our Web client unless `aud` names another. */
export async function googleToken(who: Person, aud: string = env.GOOGLE_CLIENT_ID) {
  const now = Math.floor(Date.now() / 1000);
  const claims = {
    ...who,
    iss: 'https://accounts.google.com',
    aud,
    iat: now,
    exp: now + 3600,
    email_verified: true,
    picture: `https://lh3.googleusercontent.com/${who.sub}`,
  };
  const body = `${json64({ alg: 'RS256', kid: 'test', typ: 'JWT' })}.${json64(claims)}`;
  const signature = await crypto.subtle.sign(
    'RSASSA-PKCS1-v1_5',
    privateKey,
    new TextEncoder().encode(body),
  );
  return `${body}.${base64url(new Uint8Array(signature))}`;
}

/** A request to the Worker; `bindings` stands in for a binding that fails or waits. */
export const call = (path: string, init: RequestInit = {}, bindings: typeof env = env) =>
  worker.fetch(new Request(`${env.BETTER_AUTH_URL}${path}`, init), bindings, proxy.ctx);

const ips = new Map<string, string>();
/** Each person signs in from their own IP, so no test meets the sign-in limit (30 a minute an IP). */
export function ipOf(who: Person) {
  const ip = ips.get(who.sub) ?? `10.0.${ips.size >> 8}.${ips.size & 255}`;
  ips.set(who.sub, ip);
  return ip;
}

/** Signs in as the phone does, from `ip`; the session cookie, or null when refused. */
export async function trySignIn(token: string, ip: string) {
  const response = await call('/api/auth/sign-in/social', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'expo-origin': 'reprepgo://',
      'cf-connecting-ip': ip,
    },
    body: JSON.stringify({ provider: 'google', idToken: { token } }),
  });
  if (!response.ok) return null;
  return cookiesOf(response);
}

export async function signIn(who: Person) {
  const cookie = await trySignIn(await googleToken(who), ipOf(who));
  if (!cookie) throw new Error(`${who.name} was refused`);
  return cookie;
}

const cookiesOf = (response: Response) =>
  response.headers
    .getSetCookie()
    .map((c) => c.split(';')[0])
    .join('; ');

let anonymousIps = 0;
/** Signs in anonymously as the phone does when it first shares without an account; the session cookie. */
export async function anonymously(ip = `10.1.0.${++anonymousIps}`) {
  const response = await call('/api/auth/sign-in/anonymous', {
    method: 'POST',
    headers: { 'expo-origin': 'reprepgo://', 'cf-connecting-ip': ip },
  });
  if (!response.ok) throw new Error(`anonymous sign-in answered ${response.status}`);
  return cookiesOf(response);
}

/** Signs in to Google with the anonymous session's cookie still attached, as the phone links; the new cookie. */
export async function link(who: Person, anonymousCookie: string) {
  const response = await call('/api/auth/sign-in/social', {
    method: 'POST',
    headers: {
      cookie: anonymousCookie,
      'content-type': 'application/json',
      'expo-origin': 'reprepgo://',
      'cf-connecting-ip': ipOf(who),
    },
    body: JSON.stringify({ provider: 'google', idToken: { token: await googleToken(who) } }),
  });
  if (!response.ok) throw new Error(`linking ${who.name} answered ${response.status}`);
  return cookiesOf(response);
}

type Me = { id: string; name: string; image: string; isAnonymous: boolean; consents: object[] };

/** `GET /me`: you, or the status when refused. */
export async function me(cookie: string): Promise<Me | number> {
  const response = await call('/me', { headers: { cookie } });
  return response.ok ? response.json<Me>() : response.status;
}

export async function idOf(cookie: string) {
  const you = await me(cookie);
  if (typeof you === 'number') throw new Error(`/me answered ${you}`);
  return you.id;
}

export const consent = (cookie: string, body: object) =>
  call('/consent', {
    method: 'PUT',
    headers: { cookie, 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });

let people = 0;
/** A new account, signed in: a test that counts its rows starts from none. */
export async function someone(name = 'Sam Doe') {
  const n = ++people;
  const cookie = await signIn({
    sub: `google-someone-${n}`,
    email: `someone-${n}@example.com`,
    name,
  });
  return { cookie, id: await idOf(cookie) };
}

/**
 * The hourly Cron's run at midnight (UTC) after the fixtures' workout day (`outbox.ts`), the one that also
 * sweeps traces and purges accounts. Its leagues part closes the week before and places that day's trainers.
 */
export const midnightCron = () =>
  worker.scheduled(
    {
      cron: '0 * * * *',
      scheduledTime: Date.parse('2026-11-12T00:00:00Z'),
      noRetry() {},
    },
    env,
    proxy.ctx,
  );

/**
 * How many calls in a row answer before the first 429 (`call` gives the status). The limiter counts by the
 * clock's minute, so a burst that straddles one starts counting again: it tries up to twice the limit, and
 * a route with no limit gives Infinity.
 */
export async function passedBeforeLimit(call: () => Promise<number>, limit: number) {
  for (let i = 0; i <= 2 * limit; i++) if ((await call()) === 429) return i;
  return Infinity;
}
