import { readdirSync, readFileSync } from 'node:fs';
import { getPlatformProxy } from 'wrangler';
import { afterAll, afterEach, vi } from 'vite-plus/test';

import { PHONE_DATE } from '@/arenas/contract';

import worker from '../index';
import { videoS3 } from './video-s3';
import { Jobs } from './workflow';

const server = new URL('../..', import.meta.url).pathname;
const proxy = await getPlatformProxy<Env>({
  configPath: `${server}wrangler.jsonc`,
  envFiles: [],
  persist: false,
  remoteBindings: false,
});
export const env = {
  ...proxy.env,
  COACH_JOBS: new Jobs(),
  BETTER_AUTH_SECRET: 'a test secret, long enough for Better Auth',
  GOOGLE_CLIENT_SECRET: '-',
  REVENUECAT_SECRET_KEY: 'sk_test',
  R2_ACCESS_KEY_ID: 'test-key-id',
  R2_SECRET_ACCESS_KEY: 'test-secret',
  META_CAPI_TOKEN: 'meta-token',
  OPENCODE_API_KEY: 'opencode-test',
};

for (const folder of readdirSync(`${server}migrations`).sort()) {
  const file = readFileSync(`${server}migrations/${folder}/migration.sql`, 'utf8');
  const statements = file.split('--> statement-breakpoint').filter((s) => s.trim());
  await env.DB.batch(statements.map((s) => env.DB.prepare(s)));
}
afterAll(() => proxy.dispose());
const later: Promise<unknown>[] = [];
proxy.ctx.waitUntil = (promise) => void later.push(promise);
export const settled = () => Promise.all(later.splice(0));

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
export const revenuecat: {
  asked: string[];
  customers: Map<string, number | null | 'none' | 'down'>;
} = {
  asked: [],
  customers: new Map(),
};
export const meta: { sent: { url: string; body: unknown }[]; answered: Promise<void> } = {
  sent: [],
  answered: Promise.resolve(),
};
export const coach: { asked: string[]; answers: unknown[] } = { asked: [], answers: [] };
const answered = (answer: unknown) => ({
  id: 'resp_test',
  object: 'response',
  created_at: 0,
  status: 'completed',
  model: 'gpt-6-luna',
  output: [
    {
      id: 'msg_test',
      type: 'message',
      status: 'completed',
      role: 'assistant',
      content: [{ type: 'output_text', text: JSON.stringify(answer), annotations: [] }],
    },
  ],
  usage: {
    input_tokens: 1,
    output_tokens: 1,
    total_tokens: 2,
    input_tokens_details: { cached_tokens: 0 },
    output_tokens_details: { reasoning_tokens: 0 },
  },
});
const ENTITLEMENTS =
  /^https:\/\/api\.revenuecat\.com\/v2\/projects\/proj5cf6a3d0\/customers\/([^/]+)\/active_entitlements$/;
const videos = videoS3(env.VIDEOS, env.VIDEOS_BUCKET_NAME);
vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = new URL(urlOf(input));
  if (url.origin === env.R2_ENDPOINT) return videos(url, init);
  if (urlOf(input) === 'https://www.googleapis.com/oauth2/v3/certs') return Response.json(certs);
  if (urlOf(input).startsWith('https://graph.facebook.com/')) {
    meta.sent.push({
      url: urlOf(input),
      body: typeof init?.body === 'string' ? JSON.parse(init.body) : null,
    });
    await meta.answered;
    return Response.json({ events_received: 1 });
  }
  if (
    urlOf(input) === 'https://opencode.ai/inference/openai/v1/responses' &&
    new Headers(init?.headers).get('authorization') === 'Bearer opencode-test'
  ) {
    coach.asked.push(typeof init?.body === 'string' ? init.body : '');
    const answer = coach.answers.shift();
    return answer instanceof Response ? answer : Response.json(answered(answer));
  }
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

export const call = (
  path: string,
  {
    phoneDate = new Date().toISOString().slice(0, 10),
    cf,
    ...init
  }: RequestInit & { phoneDate?: string | null } = {},
  bindings: typeof env = env,
) => {
  const request = new Request(`${env.BETTER_AUTH_URL}${path}`, init);
  if (cf) Object.defineProperty(request, 'cf', { value: cf });
  if (phoneDate) request.headers.set(PHONE_DATE, phoneDate);
  return worker.fetch(request, bindings, proxy.ctx);
};

const ips = new Map<string, string>();
export function ipOf(who: Person) {
  const ip = ips.get(who.sub) ?? `10.0.${ips.size >> 8}.${ips.size & 255}`;
  ips.set(who.sub, ip);
  return ip;
}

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
export async function anonymously(ip = `10.1.0.${++anonymousIps}`) {
  const response = await call('/api/auth/sign-in/anonymous', {
    method: 'POST',
    headers: { 'expo-origin': 'reprepgo://', 'cf-connecting-ip': ip },
  });
  if (!response.ok) throw new Error(`anonymous sign-in answered ${response.status}`);
  return cookiesOf(response);
}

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

type Me = {
  id: string;
  name: string;
  image: string;
  isAnonymous: boolean;
  consents: object[];
  videosDeleteOn: number | null;
  cloudVideos: number;
};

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
export async function someone(name = 'Sam Doe') {
  const n = ++people;
  const cookie = await signIn({
    sub: `google-someone-${n}`,
    email: `someone-${n}@example.com`,
    name,
  });
  return { cookie, id: await idOf(cookie) };
}

export async function putVideo(url: string, bytes = new Uint8Array(1024)) {
  return fetch(url, {
    method: 'PUT',
    headers: { 'content-length': String(bytes.byteLength) },
    body: bytes,
  });
}

export const videoKey = (url: string) =>
  decodeURIComponent(new URL(url).pathname).slice(env.VIDEOS_BUCKET_NAME.length + 2);

const crons: Promise<unknown>[] = [];
afterEach(() => Promise.allSettled(crons.splice(0)));
export const cronAt =
  (time: string) =>
  (bindings: typeof env = env) => {
    const run = worker.scheduled(
      { cron: '0 * * * *', scheduledTime: Date.parse(time), noRetry() {} },
      bindings,
      proxy.ctx,
    );
    crons.push(Promise.resolve(run));
    return run;
  };

export const midnightCron = cronAt('2026-11-12T00:00:00Z');
export const morningCron = cronAt('2026-11-12T05:00:00Z');

export async function passedBeforeLimit(call: () => Promise<number>, limit: number) {
  for (let i = 0; i <= 2 * limit; i++) if ((await call()) === 429) return i;
  return Infinity;
}

export const coachReview = (userId: string) =>
  env.DB.batch([
    env.DB.prepare(
      `insert into coach_reviews (user_id, written_on, month, review, created_at) values (?, '2026-11-11', '{}', '{}', 0)`,
    ).bind(userId),
    env.DB.prepare(
      `insert into coach_jobs (id, user_id, kind, status, created_at, finished_at) values (?, ?, 'review', 'written', 0, 1)`,
    ).bind(crypto.randomUUID(), userId),
  ]);
