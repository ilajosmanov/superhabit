import { createActor, SimulatedClock, waitFor } from 'xstate';
import { beforeEach, describe, expect, it, vi } from 'vite-plus/test';

import { FULL, FULL_NEXT, HISTORY, MINIMAL, MONTH, REVIEW_ONLY } from './__fixtures__/reports';
import { addPicked, coach, FIRST_ANSWERS, type Notice } from './coach';
import { entryOf } from './entry';
import { followed, followers, type Followers } from './follow';
import { allTime, look, pastReview, thisMonth, type Look } from './look';
import type { Report } from './report';
import { kept, keepReport, keepStarted } from './store';
import { markSignedOut, sessionNow } from '@/account/store';
import { db, migrateDatabase } from '@/storage/__fixtures__/database';
import { db as database } from '@/storage/database';
import { writeAccount } from '@/storage/account';
import { enqueue } from '@/storage/outbox';
import { challenges, challengeVersions, outbox, runs, settings } from '@/storage/schema';

type Init = { method?: string; body?: object; signal?: AbortSignal };
type Answer = { data: unknown; error: null } | { data: null; error: object };
const fake = vi.hoisted(() => ({
  fetch: vi.fn<(url: string, init?: Init) => Promise<unknown>>(),
  reachable: vi.fn(() => true),
}));
vi.mock('expo', () => ({ uuid: { v4: () => crypto.randomUUID() } }));
vi.mock('expo-constants', () => ({ default: {} }));
vi.mock('@/account/auth-client', () => ({
  authClient: { $fetch: fake.fetch },
  TIMEOUT_MS: 20_000,
}));
vi.mock('expo-file-system', () => ({
  Paths: { document: 'documents' },
  Directory: class {
    exists = false;
  },
}));
vi.mock('expo-network', () => ({
  getNetworkStateAsync: async () => ({ isInternetReachable: fake.reachable() }),
}));
vi.mock('@/storage/database', () => import('@/storage/__fixtures__/database'));
vi.mock('./store', async (actual) => {
  const store = await actual<typeof import('./store')>();
  return { ...store, keepReport: vi.fn(store.keepReport) };
});
vi.mock('./job', async (actual) => ({
  ...(await actual<typeof import('./job')>()),
  POLL_INTERVAL: 1,
}));

const ok = (data: unknown): Answer => ({ data, error: null });
const refused = (status: number, body: object = {}): Answer => ({
  data: null,
  error: { ...body, status, statusText: '' },
});

type Route = (init?: Init, job?: string) => Answer | Promise<Answer>;
const nothing = () => ok('');

type Running = { review: string | null; next: string | null };
const IDLE: Running = { review: null, next: null };
const latest = (answer: Answer, running: Running) =>
  answer.error ? answer : ok({ report: answer.data === '' ? null : answer.data, running });

const jobs = new Map<string, Answer>();
const jobIn = (init?: Init) => String(init?.body && 'job' in init.body ? init.body.job : '');
async function started(init: Init | undefined, route: Route) {
  const job = jobIn(init);
  if (!/^[0-9a-f-]{36}$/.test(job)) return refused(400);
  if (jobs.has(job)) return ok({ job });
  const answer = await route(init);
  if (answer.error) return answer;
  jobs.set(job, answer);
  return ok({ job });
}
const jobOf = (url: string) => url.slice(url.lastIndexOf('/') + 1);
function ended(url: string) {
  const answer = jobs.get(jobOf(url));
  if (!answer) return refused(404);
  return ok(
    answer.data === '' ? { status: 'refused' } : { status: 'written', report: answer.data },
  );
}

const synced = () => ok({ results: [{ ok: true }] });

function server({
  sync = synced,
  read = nothing,
  review = nothing,
  next = nothing,
  month = nothing,
  history = nothing,
  past = nothing,
  running = () => IDLE,
  job,
}: Partial<
  Record<'sync' | 'read' | 'review' | 'next' | 'month' | 'history' | 'past' | 'job', Route>
> & {
  running?: () => Running;
}) {
  fake.fetch.mockImplementation(async (url, init) => {
    if (url.endsWith('/sync')) return sync(init);
    if (url.includes('/coach/job/'))
      return job && jobs.has(jobOf(url)) ? job(init, jobOf(url)) : ended(url);
    if (url.endsWith('/coach/next')) return started(init, next);
    if (url.includes('/coach/month?')) return month(init);
    if (url.endsWith('/coach/history')) return history(init);
    if (url.includes('/coach/review/')) return past(init);
    return init?.method === 'POST' ? started(init, review) : latest(await read(init), running());
  });
}

const calls = () => fake.fetch.mock.calls.map(([url, init]) => `${init?.method ?? 'GET'} ${url}`);
const asked = () =>
  fake.fetch.mock.calls.flatMap(([url, init]) =>
    init?.method === 'POST' && !url.endsWith('/sync') ? [jobIn(init)] : [],
  );
const GET_REVIEW = expect.stringMatching(/^GET .*\/coach\/review$/);

const TODAY = '2026-11-23';
const THREE_DAYS = ['2026-11-18', '2026-11-20', '2026-11-22'];
const OLD = { ...REVIEW_ONLY, id: 1, writtenOn: '2026-10-20' };
const OLD_PLAN = { ...FULL, id: 1, writtenOn: '2026-10-20' };

const ready = vi.fn<(notice: Notice) => void>();
let following: Followers = createActor(followers);

function open(write = false, clock?: SimulatedClock) {
  const entryFor = (one: Report | null) =>
    entryOf({ paid: true, alive: THREE_DAYS, report: one, today: TODAY });
  const actor = createActor(coach, {
    input: { write, entryFor, ready, followers: following },
    ...(clock && { clock }),
  });
  actor.start();
  return actor;
}

const drained = () => new Promise((resolve) => setTimeout(resolve, 0));
const settled = (actor: ReturnType<typeof open>) =>
  waitFor(
    actor,
    (state) =>
      state.matches('locked') ||
      state.matches({ open: 'start' }) ||
      state.matches({ open: 'shown' }) ||
      state.matches({ open: 'asking' }),
  );

async function wrote(answer: Route) {
  server({ review: answer });
  return settled(open(true));
}

const asks = {
  review: () => open(true),
  plan: () => {
    keepReport(REVIEW_ONLY);
    const actor = open();
    actor.send({ type: 'ask' });
    actor.send({ type: 'build' });
    return actor;
  },
};

async function built(answer: Route) {
  keepReport(REVIEW_ONLY);
  server({ next: answer });
  const actor = open();
  actor.send({ type: 'ask' });
  actor.send({ type: 'build' });
  return settled(actor);
}

beforeEach(async () => {
  await migrateDatabase();
  db().delete(settings).run();
  db().delete(outbox).run();
  db().delete(runs).run();
  db().delete(challengeVersions).run();
  db().delete(challenges).run();
  database().transaction((tx) => writeAccount(tx, { id: 'me', name: 'Me', image: null }));
  fake.fetch.mockReset();
  fake.reachable.mockReturnValue(true);
  ready.mockReset();
  jobs.clear();
  following.stop();
  following = createActor(followers).start();
});

describe('coach', () => {
  it('shows a kept recent review at once, even from the card, and keeps the newer one the server has', async () => {
    const newer = { ...MINIMAL, writtenOn: '2026-11-22' };
    keepReport(MINIMAL);
    server({ read: () => ok(newer) });
    const actor = open(true);
    expect(actor.getSnapshot().value).toEqual({ open: 'shown' });
    await vi.waitFor(() => expect(kept()?.report).toEqual(newer));
    expect(actor.getSnapshot().value).toEqual({ open: 'shown' });
    expect(calls()).toEqual([GET_REVIEW]);
  });

  it('writes the review on the card tap: sends what this phone has not sent, then asks for the review of its own day', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 10, 23, 0, 30));
    database().transaction((tx) =>
      enqueue(tx, { entity: 'workout', entityId: 'w1', op: 'add', data: { id: 'w1' } }),
    );
    const done = await wrote(() => ok(REVIEW_ONLY));
    vi.useRealTimers();
    expect(done.value).toEqual({ open: 'shown' });
    expect(
      calls()
        .filter((call) => !call.includes('/coach/month?'))
        .slice(0, 3),
    ).toEqual([
      GET_REVIEW,
      expect.stringMatching(/^POST .*\/sync$/),
      expect.stringMatching(/^POST .*\/coach\/review$/),
    ]);
    const sent = fake.fetch.mock.calls.find(
      ([url, init]) => init?.method === 'POST' && url.endsWith('/coach/review'),
    );
    expect(sent?.[1]?.body).toEqual({
      job: expect.stringMatching(/^[0-9a-f-]{36}$/),
      today: '2026-11-23',
    });
    expect(kept()).toEqual({ report: REVIEW_ONLY, started: {}, profile: null, news: null });
    expect(calls().some((call) => call.endsWith('/coach/next'))).toBe(false);
    expect(ready.mock.calls).toEqual([['review']]);
  });

  it('asks for the plan right after the review when answers are remembered', async () => {
    keepReport(OLD_PLAN);
    server({ read: () => ok(OLD_PLAN), review: () => ok(REVIEW_ONLY), next: () => ok(FULL) });
    const done = await settled(open(true));
    expect(done.value).toEqual({ open: 'shown' });
    expect(calls().filter((call) => call.startsWith('POST'))).toEqual([
      expect.stringMatching(/^POST .*\/coach\/review$/),
      expect.stringMatching(/^POST .*\/coach\/next$/),
    ]);
    const sent = fake.fetch.mock.calls.find(([url]) => url.endsWith('/coach/next'));
    expect(sent?.[1]?.body).toEqual({
      job: expect.any(String),
      profile: FULL_NEXT.profile,
      review: REVIEW_ONLY.id,
    });
    const [review, plan] = asked();
    expect(plan).not.toBe(review);
    expect(kept()?.report).toEqual(FULL);
    expect(ready.mock.calls).toEqual([['review'], ['next']]);
  });

  it('lands a plan asked for right after the review that fails on the questions, with the review kept', async () => {
    keepReport(OLD_PLAN);
    server({ read: () => ok(OLD_PLAN), review: () => ok(REVIEW_ONLY), next: () => refused(500) });
    const done = await settled(open(true));
    expect(done.value).toEqual({ open: 'asking' });
    expect(done.context.problem).toBe('failed');
    expect(done.context.answers).toEqual(FULL_NEXT.profile);
    expect(kept()?.report).toEqual(REVIEW_ONLY);
    expect(ready.mock.calls).toEqual([['review']]);
  });

  it('shows the review the server already has for this month instead of writing one on the card tap', async () => {
    server({ read: () => ok(MINIMAL), review: () => ok(REVIEW_ONLY) });
    const done = await settled(open(true));
    expect(done.value).toEqual({ open: 'shown' });
    expect(calls()).toEqual([GET_REVIEW]);
    expect(kept()?.report).toEqual(MINIMAL);
  });

  it.each([
    ['kept on the phone', true],
    ['on the server only', false],
  ])('writes a new review over an old one %s on the card tap', async (_, onPhone) => {
    if (onPhone) keepReport(OLD);
    server({ read: () => ok(OLD), review: () => ok(REVIEW_ONLY) });
    const actor = open(true);
    expect(actor.getSnapshot().value).toEqual({ open: 'waiting' });
    await waitFor(actor, (state) => state.matches({ open: 'shown' }));
    expect(kept()?.report).toEqual(REVIEW_ONLY);
  });

  it('shows the review the server finished after the phone stopped waiting for it', async () => {
    const reads = [ok(''), ok(MINIMAL)];
    server({ read: () => reads.shift() ?? ok(MINIMAL), review: () => refused(500) });
    const actor = open(true);
    await waitFor(actor, (state) => state.matches({ open: 'shown' }));
    expect(kept()?.report).toEqual(MINIMAL);
    actor.send({ type: 'ask' });
    expect(actor.getSnapshot().context.problem).toBeNull();
  });

  it('opened any other way with no review anywhere, writes one only on its own tap', async () => {
    server({ review: () => ok(REVIEW_ONLY) });
    const actor = open();
    await waitFor(actor, (state) => state.matches({ open: 'start' }));
    await drained();
    expect(calls()).toEqual([GET_REVIEW]);
    actor.send({ type: 'write' });
    await waitFor(actor, (state) => state.matches({ open: 'shown' }));
    expect(kept()?.report).toEqual(REVIEW_ONLY);
  });

  it('asks for the challenges with the answers given, and keeps them with the review', async () => {
    keepReport(REVIEW_ONLY);
    server({ next: () => ok(FULL) });
    const actor = open();
    actor.send({ type: 'ask' });
    expect(actor.getSnapshot().value).toEqual({ open: 'asking' });
    expect(actor.getSnapshot().context.answers).toBeNull();
    actor.send({ type: 'answer', answers: FULL_NEXT.profile });
    actor.send({ type: 'build' });
    const done = await settled(actor);
    expect(done.value).toEqual({ open: 'shown' });
    const sent = fake.fetch.mock.calls.find(([url]) => url.endsWith('/coach/next'));
    expect(sent?.[1]).toMatchObject({
      method: 'POST',
      body: { job: expect.any(String), profile: FULL_NEXT.profile, review: REVIEW_ONLY.id },
    });
    expect(kept()).toEqual({ report: FULL, started: {}, profile: FULL_NEXT.profile, news: null });
  });

  it('reopens the questions with the last answers, also after a new review', async () => {
    keepReport(FULL);
    server({ review: () => ok(REVIEW_ONLY), next: () => ok(FULL) });
    const actor = open();
    actor.send({ type: 'ask' });
    expect(actor.getSnapshot().context.answers).toEqual(FULL_NEXT.profile);
    actor.send({ type: 'back' });
    actor.send({ type: 'write' });
    await waitFor(actor, (state) => state.matches({ open: 'shown' }));
    actor.send({ type: 'ask' });
    expect(actor.getSnapshot().context.answers).toEqual(FULL_NEXT.profile);
  });

  it('keeps which suggestions were started when the server has the same review', async () => {
    keepReport(FULL);
    keepStarted(0, 'c1');
    server({ read: () => ok(FULL) });
    open();
    await vi.waitFor(() => expect(fake.fetch).toHaveBeenCalledTimes(1));
    await drained();
    expect(kept()?.started).toEqual({ 0: 'c1' });
  });

  it('keeps the person on the questions when the newer review arrives while they answer', async () => {
    keepReport(MINIMAL);
    const slow = Promise.withResolvers<Answer>();
    server({ read: () => slow.promise });
    const actor = open();
    actor.send({ type: 'ask' });
    actor.send({ type: 'answer', answers: FULL_NEXT.profile });
    const newer = { ...MINIMAL, writtenOn: '2026-11-22' };
    slow.resolve(ok(newer));
    await vi.waitFor(() => expect(kept()?.report).toEqual(newer));
    expect(actor.getSnapshot().value).toEqual({ open: 'asking' });
    expect(actor.getSnapshot().context.answers).toEqual(FULL_NEXT.profile);
  });

  it('lets a slow read from before a new review not replace it', async () => {
    keepReport(FULL);
    const slow = Promise.withResolvers<Answer>();
    const reads = [slow.promise, ok(MINIMAL)];
    server({
      read: () => reads.shift() ?? ok(MINIMAL),
      review: () => ok(REVIEW_ONLY),
      next: () => ok(MINIMAL),
    });
    const actor = open();
    actor.send({ type: 'write' });
    await waitFor(actor, (state) => state.matches({ open: 'shown' }));
    slow.resolve(ok({ ...FULL, writtenOn: '2026-11-22' }));
    await drained();
    expect(kept()?.report).toEqual(MINIMAL);
  });

  it('keeps the newer review when a read brings an older one', async () => {
    keepReport(MINIMAL);
    server({ read: () => ok(OLD) });
    open();
    await vi.waitFor(() => expect(fake.fetch).toHaveBeenCalledTimes(1));
    await drained();
    expect(kept()?.report).toEqual(MINIMAL);
  });

  it.each([
    ['fails', () => refused(500)],
    [
      'answers after the account changed',
      () => {
        database().transaction((tx) =>
          writeAccount(tx, { id: 'other', name: 'Other', image: null }),
        );
        return ok(MINIMAL);
      },
    ],
  ])('changes nothing on screen when the read in the background %s', async (_, answer) => {
    keepReport(FULL);
    server({ read: answer });
    const actor = open();
    await vi.waitFor(() => expect(fake.fetch).toHaveBeenCalledTimes(1));
    await drained();
    expect(actor.getSnapshot().value).toEqual({ open: 'shown' });
    expect(actor.getSnapshot().context.problem).toBeNull();
    expect(kept()?.report).toEqual(FULL);
  });

  const start = { open: 'start' };
  it.each([
    ['nothing written', ok(''), start, 'unwritten'],
    ['too few days', refused(409, { trainedDays: 1, needed: 3 }), start, 'short'],
    [
      'five reviews today',
      refused(429, { error: 'all reviews', limit: 'daily' }),
      start,
      'tomorrow',
    ],
    ['a minute of too many calls', refused(429, { error: 'wait a minute' }), start, 'failed'],
    ['a server failure', refused(500), start, 'failed'],
    ['no Pro', refused(402), 'locked', null],
  ] as const)('lands a review with %s in its state', async (_, answer, state, problem) => {
    const done = await wrote(() => answer);
    expect(done.value).toEqual(state);
    expect(done.context.problem).toBe(problem);
    expect(kept()).toBeNull();
    expect(ready).not.toHaveBeenCalled();
  });

  const asking = { open: 'asking' };
  it.each([
    ['nothing written', ok(''), asking, 'unbuilt'],
    ['five tries', refused(429, { error: 'all tries', limit: 'daily' }), asking, 'tries'],
    ['no review on the server', refused(409, { error: 'no review' }), asking, 'lost'],
    ['a server failure', refused(500), asking, 'failed'],
    ['no Pro', refused(402), 'locked', null],
  ] as const)(
    'lands challenges with %s in its state and keeps the review',
    async (_, answer, state, problem) => {
      const done = await built(() => answer);
      expect(done.value).toEqual(state);
      expect(done.context.problem).toBe(problem);
      expect(kept()?.report).toEqual(REVIEW_ONLY);
      expect(ready).not.toHaveBeenCalled();
    },
  );

  it('does not call a refused send of the outbox the review limit', async () => {
    database().transaction((tx) =>
      enqueue(tx, { entity: 'workout', entityId: 'w1', op: 'add', data: { id: 'w1' } }),
    );
    fake.fetch.mockImplementation(async (url, init) => {
      if (url.endsWith('/sync')) return refused(429, { error: 'sent all it may today' });
      return init?.method === 'POST' ? ok(MINIMAL) : latest(ok(''), IDLE);
    });
    const done = await settled(open(true));
    expect(done.context.problem).toBe('failed');
    expect(kept()).toBeNull();
  });

  it('says how many more days the coach needs', async () => {
    const done = await wrote(() => refused(409, { trainedDays: 1, needed: 3 }));
    expect(done.context.left).toBe(2);
  });

  it('tells no internet apart from a failure, for the review and the challenges', async () => {
    fake.reachable.mockReturnValue(false);
    const offline = () => Promise.reject(new TypeError('Network'));
    expect((await wrote(offline)).context.problem).toBe('offline');
    expect((await built(offline)).context.problem).toBe('offline');
  });

  it.each([
    ['review', wrote],
    ['challenges', built],
  ])('drops the %s when it arrives after the account on the phone changed', async (_, ask) => {
    const done = await ask(() => {
      database().transaction((tx) => writeAccount(tx, { id: 'other', name: 'Other', image: null }));
      return ok(FULL);
    });
    expect(done.context.problem).toBeNull();
    expect(kept()?.report ?? null).not.toEqual(FULL);
  });
});

describe('waiting for the coach to write', () => {
  const polls = () =>
    calls().filter((call) => call.includes('/coach/job/') && jobs.has(jobOf(call)));
  const job = (...answers: Route[]) => {
    const route = (init?: Init) => (answers.length > 1 ? answers.shift() : answers[0])?.(init);
    return (init?: Init) => route(init) ?? refused(500);
  };
  const running = () => ok({ status: 'running' });
  const later = (answer: Route) => () => {
    vi.setSystemTime(Date.now() + 30_000);
    return answer();
  };

  it('asks again while the job runs, and shows the review it wrote, leaving no news once it took it', async () => {
    server({
      review: () => ok(''),
      job: job(running, running, () => ok({ status: 'written', report: REVIEW_ONLY })),
    });
    const done = await settled(open(true));
    expect(done.value).toEqual({ open: 'shown' });
    expect(kept()).toMatchObject({ report: REVIEW_ONLY, news: null });
    expect(polls()).toHaveLength(3);
  });

  it('tells a failed job apart from one that wrote nothing', async () => {
    server({ review: () => ok(''), job: () => ok({ status: 'failed' }) });
    const failed = await settled(open(true));
    expect(failed.value).toEqual({ open: 'start' });
    expect(failed.context.problem).toBe('failed');

    server({ review: () => ok(''), job: () => ok({ status: 'refused' }) });
    expect((await settled(open(true))).context.problem).toBe('unwritten');
    expect(ready).not.toHaveBeenCalled();
  });

  const posts = () => calls().filter((call) => call.startsWith('POST') && !call.endsWith('/sync'));
  const writtenJob = () => ok({ status: 'written', report: REVIEW_ONLY });

  it('keeps asking past two minutes while the server says the job runs, and shows the review it wrote', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    server({
      review: () => ok(''),
      job: job(...Array<Route>(6).fill(later(running)), later(writtenJob)),
    });
    const done = await settled(open(true));
    vi.useRealTimers();
    expect(done.value).toEqual({ open: 'shown' });
    expect(done.context.problem).toBeNull();
    expect(kept()?.report).toEqual(REVIEW_ONLY);
    expect(polls()).toHaveLength(7);
  });

  const months = () => calls().filter((call) => call.includes('/coach/month?'));

  it('loads the month once each time it writes, and drops it when the review is written', async () => {
    let answer: Route = running;
    server({ review: () => ok(''), month: () => ok(MONTH), job: (init) => answer(init) });
    const actor = open(true);
    await waitFor(actor, (state) => state.matches('writing') && state.context.month !== 'loading');
    expect(actor.getSnapshot().context.month).toEqual(MONTH);
    await vi.waitFor(() => expect(polls().length).toBeGreaterThan(2));
    expect(months()).toHaveLength(1);
    answer = writtenJob;
    const done = await settled(actor);
    expect(done.context.month).toBeNull();
    actor.send({ type: 'write' });
    await settled(actor);
    actor.stop();
    expect(months()).toHaveLength(2);
  });

  it('writes the review when the month does not load, showing no month meanwhile', async () => {
    let answer: Route = running;
    server({ review: () => ok(''), month: () => refused(500), job: (init) => answer(init) });
    const actor = open(true);
    await vi.waitFor(() => expect(months()).toHaveLength(1));
    await waitFor(actor, (state) => state.matches('writing') && state.context.month === null);
    answer = writtenJob;
    const done = await settled(actor);
    expect(done.value).toEqual({ open: 'shown' });
    actor.stop();
    expect(done.context.problem).toBeNull();
    expect(kept()?.report).toEqual(REVIEW_ONLY);
  });

  it('says it takes longer than usual after half a minute, and keeps waiting', async () => {
    const clock = new SimulatedClock();
    let answer: Route = running;
    server({ review: () => ok(''), job: (init) => answer(init) });
    const actor = open(true, clock);
    await waitFor(actor, (state) => state.matches('writing'));
    clock.increment(29_999);
    expect(actor.getSnapshot().context.slow).toBe(false);
    clock.increment(1);
    expect(actor.getSnapshot().matches('writing')).toBe(true);
    expect(actor.getSnapshot().context.slow).toBe(true);
    answer = writtenJob;
    const done = await settled(actor);
    expect(done.value).toEqual({ open: 'shown' });
    expect(done.context.slow).toBe(false);
  });

  it('joins the review the server is writing when opened, asking for no other, and shows it', async () => {
    keepReport(OLD);
    const runs: Running[] = [{ review: 'review-joined', next: null }];
    jobs.set('review-joined', ok(REVIEW_ONLY));
    server({
      read: () => ok(OLD),
      review: () => ok(MINIMAL),
      running: () => runs.shift() ?? IDLE,
      job: job(running, writtenJob),
    });
    const actor = open(true);
    await waitFor(actor, (state) => state.matches('writing'));
    const done = await settled(actor);
    expect(done.value).toEqual({ open: 'shown' });
    expect(kept()?.report).toEqual(REVIEW_ONLY);
    expect(posts()).toEqual([]);
    expect(polls()).toHaveLength(2);
  });

  it('joins the plan the server is building for the review it shows, asking for no other', async () => {
    keepReport(REVIEW_ONLY);
    const runs: Running[] = [{ review: null, next: 'next-joined' }];
    jobs.set('next-joined', ok(FULL));
    server({
      read: () => ok(REVIEW_ONLY),
      next: () => ok(MINIMAL),
      running: () => runs.shift() ?? IDLE,
    });
    const actor = open();
    await waitFor(actor, (state) => state.matches('building'));
    const done = await settled(actor);
    expect(done.value).toEqual({ open: 'shown' });
    expect(kept()?.report).toEqual(FULL);
    expect(posts()).toEqual([]);
    expect(done.context.answers).toEqual(FULL_NEXT.profile);
    expect(ready.mock.calls).toEqual([['next']]);
  });

  it('shows the plan another phone built for the review it joins, asking for no other', async () => {
    keepReport(OLD_PLAN);
    const runs: Running[] = [{ review: 'review-planned', next: null }];
    jobs.set('review-planned', ok(FULL));
    server({
      read: () => ok(OLD_PLAN),
      next: () => ok(MINIMAL),
      running: () => runs.shift() ?? IDLE,
    });
    const done = await settled(open(true));
    expect(done.value).toEqual({ open: 'shown' });
    expect(kept()?.report).toEqual(FULL);
    expect(posts()).toEqual([]);
  });

  it('writes the review the card asked for while a plan for the old review runs', async () => {
    keepReport(OLD);
    const runs: Running[] = [{ review: null, next: 'next-old' }];
    jobs.set('next-old', ok(OLD_PLAN));
    server({
      read: () => ok(OLD),
      review: () => ok(REVIEW_ONLY),
      running: () => runs.shift() ?? IDLE,
    });
    const done = await settled(open(true));
    expect(done.value).toEqual({ open: 'shown' });
    expect(kept()?.report).toEqual(REVIEW_ONLY);
    expect(posts()).toEqual([expect.stringMatching(/^POST .*\/coach\/review$/)]);
    expect(calls().some((call) => call.endsWith('/coach/job/next-old'))).toBe(false);
  });

  const jobCalls = () => calls().filter((call) => call.includes('/coach/job/'));
  const reread = async (actor: ReturnType<typeof open>) => {
    await vi.waitFor(() =>
      expect(calls().filter((call) => /^GET .*\/coach\/review$/.test(call))).toHaveLength(2),
    );
    await drained();
    return actor.getSnapshot();
  };

  it('shows why a joined review failed, joins no plan for the old review, and writes the review on its tap', async () => {
    keepReport(OLD);
    let posted = false;
    const runs: Running[] = [{ review: 'review-dead', next: 'next-old' }];
    fake.fetch.mockImplementation(async (url, init) => {
      if (url.endsWith('/sync')) return synced();
      if (url.endsWith('/coach/job/review-dead')) return ok({ status: 'failed' });
      if (url.endsWith('/coach/job/next-old')) return ok({ status: 'written', report: OLD_PLAN });
      if (url.endsWith('/coach/job/review-new')) return writtenJob();
      if (init?.method === 'POST') {
        posted = true;
        return ok({ job: 'review-new' });
      }
      if (posted) return latest(ok(REVIEW_ONLY), IDLE);
      return latest(ok(OLD), runs.shift() ?? { review: null, next: 'next-old' });
    });
    const actor = open(true);
    await waitFor(actor, (state) => state.matches('writing'));
    await waitFor(actor, (state) => state.matches({ open: 'start' }));
    const after = await reread(actor);
    expect(after.value).toEqual({ open: 'start' });
    expect(after.context.problem).toBe('failed');
    expect(jobCalls()).toEqual([expect.stringMatching(/\/coach\/job\/review-dead$/)]);
    actor.send({ type: 'write' });
    const done = await waitFor(actor, (state) => state.matches({ open: 'shown' }));
    expect(done.context.problem).toBeNull();
    expect(kept()?.report).toEqual(REVIEW_ONLY);
    expect(posts()).toEqual([expect.stringMatching(/^POST .*\/coach\/review$/)]);
  });

  it('stays on the questions with the failure after giving up on a joined plan, and on its tap asks for that same job and shows it', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    fake.reachable.mockReturnValue(false);
    keepReport(REVIEW_ONLY);
    let stuck: Route = later(offline);
    fake.fetch.mockImplementation(async (url, init) => {
      if (url.endsWith('/coach/job/next-stuck')) return stuck();
      if (init?.method === 'POST') return ok({ job: jobIn(init) });
      return latest(ok(REVIEW_ONLY), { review: null, next: 'next-stuck' });
    });
    const actor = open();
    await waitFor(actor, (state) => state.matches('building'));
    await waitFor(actor, (state) => state.matches({ open: 'asking' }));
    const after = await reread(actor);
    expect(after.value).toEqual({ open: 'asking' });
    expect(after.context.problem).toBe('offline');
    expect(jobCalls()).toHaveLength(5);
    stuck = () => ok({ status: 'written', report: FULL });
    actor.send({ type: 'build' });
    const done = await waitFor(actor, (state) => state.matches({ open: 'shown' }));
    vi.useRealTimers();
    expect(kept()?.report).toEqual(FULL);
    expect(asked()).toEqual(['next-stuck']);
    expect(done.context.problem).toBeNull();
  });

  async function givenUp(news: 'review' | 'plan', read: Route = nothing) {
    vi.useFakeTimers({ toFake: ['Date'] });
    fake.reachable.mockReturnValue(false);
    const report = news === 'review' ? REVIEW_ONLY : FULL;
    let old: string | undefined;
    let first: Route = later(offline);
    server({
      read,
      review: () => ok(''),
      next: () => ok(''),
      job: (init, id) => {
        old ??= id;
        return id === old ? first(init) : ok({ status: 'written', report });
      },
    });
    const actor = asks[news]();
    const gone = await settled(actor);
    expect(gone.context.problem).toBe('offline');
    return {
      actor,
      report,
      end: (route: Route) => {
        first = route;
      },
      asked: () => calls().filter((call) => old && call.endsWith(old)).length,
      tap: () => actor.send({ type: news === 'review' ? 'write' : 'build' }),
    };
  }

  it.each(['review', 'plan'] as const)(
    'asks for the same %s on the tap after giving up on it, and shows what the server wrote meanwhile',
    async (news) => {
      const { actor, report, end, tap } = await givenUp(news);
      end(() => ok({ status: 'written', report }));
      tap();
      const done = await waitFor(actor, (state) => state.matches({ open: 'shown' }));
      vi.useRealTimers();
      expect(kept()?.report).toEqual(report);
      const [first, again] = asked();
      expect(asked()).toHaveLength(2);
      expect(again).toBe(first);
      expect(jobs.size).toBe(1);
      expect(done.context.problem).toBeNull();
    },
  );

  it.each(['review', 'plan'] as const)(
    'asks for a new %s on the tap after the server said the one it asked for failed',
    async (news) => {
      const { actor, report, end, tap } = await givenUp(news);
      end(() => ok({ status: 'failed' }));
      fake.reachable.mockReturnValue(true);
      tap();
      const failed = await settled(actor);
      expect(failed.context.problem).toBe('failed');
      tap();
      await waitFor(actor, (state) => state.matches({ open: 'shown' }));
      vi.useRealTimers();
      const [first, again, fresh] = asked();
      expect(again).toBe(first);
      expect(fresh).not.toBe(first);
      expect(kept()?.report).toEqual(report);
    },
  );

  it.each([
    ['review', 'review', REVIEW_ONLY, 'write'],
    ['plan', 'next', FULL, 'build'],
  ] as const)(
    'asks for a new %s on the tap after the server refused the ask',
    async (news, route, report, tap) => {
      const answers = [refused(400), ok(report)];
      server({ [route]: () => answers.shift() ?? refused(500) });
      const actor = asks[news]();
      expect((await settled(actor)).context.problem).toBe('failed');
      actor.send({ type: tap });
      await waitFor(actor, (state) => state.matches({ open: 'shown' }));
      const [first, fresh] = asked();
      expect(asked()).toHaveLength(2);
      expect(fresh).not.toBe(first);
      expect(kept()?.report).toEqual(report);
    },
  );

  const lostOldPlan = (init?: Init) => {
    jobs.set(jobIn(init), ok(OLD_PLAN));
    return Promise.reject(new TypeError('Network'));
  };

  it('asks for new challenges for the newer review a read kept after giving up on a plan', async () => {
    keepReport(OLD);
    const reads = [ok(OLD), ok({ ...MINIMAL, next: null })];
    const plans: Route[] = [lostOldPlan, () => ok(MINIMAL)];
    server({
      read: () => reads.shift() ?? nothing(),
      next: (init) => (plans.shift() ?? nothing)(init),
    });
    const actor = open();
    actor.send({ type: 'ask' });
    actor.send({ type: 'build' });
    expect((await settled(actor)).context.problem).toBe('failed');
    await vi.waitFor(() => expect(kept()?.report.id).toBe(3));
    actor.send({ type: 'build' });
    expect(actor.getSnapshot().value).toEqual({ open: 'shown' });
    actor.send({ type: 'ask' });
    actor.send({ type: 'build' });
    await waitFor(actor, (state) => state.matches('building'));
    const done = await settled(actor);
    const [first, fresh] = asked();
    expect(fresh).not.toBe(first);
    expect(done.value).toEqual({ open: 'shown' });
    expect(kept()?.report).toEqual(MINIMAL);
    expect(done.context.problem).toBeNull();
  });

  const planBodies = () =>
    fake.fetch.mock.calls.flatMap(([url, init]) =>
      url.endsWith('/coach/next') ? [init?.body] : [],
    );

  it('asks for new challenges for the newer review a follower kept after giving up on a plan', async () => {
    keepReport(OLD);
    const newer = { ...MINIMAL, next: null };
    jobs.set('review-new', ok(newer));
    let reads = 0;
    const plans: Route[] = [lostOldPlan, () => ok(MINIMAL)];
    server({
      read: async () => {
        reads += 1;
        if (reads === 1) return ok(OLD);
        if (reads === 2)
          await followed(following, { job: 'review-new', news: 'review', session: sessionNow() });
        return ok(newer);
      },
      next: (init) => (plans.shift() ?? nothing)(init),
    });
    const actor = open();
    actor.send({ type: 'ask' });
    actor.send({ type: 'build' });
    expect((await settled(actor)).context.problem).toBe('failed');
    await vi.waitFor(() => expect(kept()?.report).toEqual(newer));
    await drained();
    actor.send({ type: 'build' });
    expect(actor.getSnapshot().value).toEqual({ open: 'shown' });
    actor.send({ type: 'ask' });
    actor.send({ type: 'build' });
    await waitFor(actor, (state) => state.matches('building'));
    const done = await settled(actor);
    const [first, fresh] = asked();
    expect(fresh).not.toBe(first);
    expect(planBodies()).toEqual([
      { job: first, profile: FIRST_ANSWERS, review: OLD.id },
      { job: fresh, profile: FIRST_ANSWERS, review: MINIMAL.id },
    ]);
    expect(kept()?.report).toEqual(MINIMAL);
    expect(done.context.problem).toBeNull();
    actor.stop();
  });

  it('asks for the same challenges after giving up when a read brings an older review than the kept one', async () => {
    const { actor, report, end, tap } = await givenUp('plan', () => ok(OLD));
    await vi.waitFor(() =>
      expect(calls().filter((call) => /^GET .*\/coach\/review$/.test(call))).toHaveLength(2),
    );
    await drained();
    end(() => ok({ status: 'written', report }));
    tap();
    await waitFor(actor, (state) => state.matches({ open: 'shown' }));
    vi.useRealTimers();
    const [first, again] = asked();
    expect(asked()).toHaveLength(2);
    expect(again).toBe(first);
    expect(kept()?.report).toEqual(report);
  });

  it('asks for no plan for a newer review a read kept while the questions were open, shows it, says so, and asks for it from there', async () => {
    keepReport(OLD);
    const newer = { ...MINIMAL, next: null };
    const slow = Promise.withResolvers<Answer>();
    server({ read: () => slow.promise, next: () => ok(MINIMAL) });
    const actor = open();
    actor.send({ type: 'ask' });
    slow.resolve(ok(newer));
    await vi.waitFor(() => expect(kept()?.report).toEqual(newer));
    actor.send({ type: 'build' });
    expect(actor.getSnapshot().value).toEqual({ open: 'shown' });
    expect(planBodies()).toEqual([]);
    expect(ready.mock.calls).toEqual([['newer']]);
    actor.send({ type: 'ask' });
    actor.send({ type: 'build' });
    const done = await settled(actor);
    expect(planBodies()).toEqual([
      { job: expect.any(String), profile: FIRST_ANSWERS, review: MINIMAL.id },
    ]);
    expect(done.value).toEqual({ open: 'shown' });
    expect(kept()?.report).toEqual(MINIMAL);
  });

  it('shows the newer review when the plan was asked for an older one, says so, and asks for the newer review from there', async () => {
    keepReport(REVIEW_ONLY);
    const newer = { ...MINIMAL, next: null };
    const recovery = Promise.withResolvers<Answer>();
    const reads = [ok(REVIEW_ONLY), recovery.promise];
    const plans: Route[] = [() => refused(409, { error: 'newer', newer: true }), () => ok(MINIMAL)];
    server({
      read: () => reads.shift() ?? ok(newer),
      next: (init) => (plans.shift() ?? nothing)(init),
    });
    const actor = open();
    actor.send({ type: 'ask' });
    actor.send({ type: 'build' });
    const turnedAway = await settled(actor);
    expect(turnedAway.value).toEqual({ open: 'shown' });
    expect(turnedAway.context.problem).toBeNull();
    expect(ready.mock.calls).toEqual([['newer']]);
    actor.send({ type: 'ask' });
    recovery.resolve(ok(newer));
    await vi.waitFor(() => expect(kept()?.report).toEqual(newer));
    actor.send({ type: 'build' });
    expect(actor.getSnapshot().value).toEqual({ open: 'shown' });
    expect(planBodies()).toHaveLength(1);
    actor.send({ type: 'ask' });
    actor.send({ type: 'build' });
    const done = await settled(actor);
    const sent = planBodies();
    expect(ready.mock.calls).toEqual([['newer'], ['newer'], ['next']]);
    expect(sent).toEqual([
      { job: expect.any(String), profile: FIRST_ANSWERS, review: REVIEW_ONLY.id },
      { job: expect.any(String), profile: FIRST_ANSWERS, review: MINIMAL.id },
    ]);
    const [first, fresh] = asked();
    expect(fresh).not.toBe(first);
    expect(done.value).toEqual({ open: 'shown' });
    expect(kept()?.report).toEqual(MINIMAL);
  });

  it('asks for new challenges for the review it just wrote, not the plan it gave up on before', async () => {
    keepReport(OLD);
    const plans: Route[] = [lostOldPlan, () => ok(FULL)];
    server({ review: () => ok(REVIEW_ONLY), next: (init) => (plans.shift() ?? nothing)(init) });
    const actor = open();
    actor.send({ type: 'ask' });
    actor.send({ type: 'answer', answers: FULL_NEXT.profile });
    actor.send({ type: 'build' });
    expect((await settled(actor)).context.problem).toBe('failed');
    actor.send({ type: 'write' });
    await waitFor(actor, (state) => state.matches('building'));
    const done = await settled(actor);
    const [gaveUp, review, plan] = asked();
    expect(review).not.toBe(gaveUp);
    expect(plan).not.toBe(gaveUp);
    expect(done.value).toEqual({ open: 'shown' });
    expect(kept()?.report).toEqual(FULL);
  });

  it('asks for new challenges once the answers changed after giving up', async () => {
    const { actor, end, tap } = await givenUp('plan');
    end(() => ok({ status: 'written', report: MINIMAL }));
    actor.send({ type: 'answer', answers: FULL_NEXT.profile });
    tap();
    await waitFor(actor, (state) => state.matches({ open: 'shown' }));
    vi.useRealTimers();
    const [first, fresh] = asked();
    expect(fresh).not.toBe(first);
    expect(kept()?.report).toEqual(FULL);
  });

  it('asks for the same review on the tap after the answer to its ask was lost', async () => {
    fake.reachable.mockReturnValue(false);
    server({
      review: (init) => {
        jobs.set(jobIn(init), ok(REVIEW_ONLY));
        return Promise.reject(new TypeError('Network'));
      },
    });
    const actor = open(true);
    expect((await settled(actor)).context.problem).toBe('offline');
    actor.send({ type: 'write' });
    await waitFor(actor, (state) => state.matches({ open: 'shown' }));
    const [first, again] = asked();
    expect(asked()).toHaveLength(2);
    expect(again).toBe(first);
    expect(jobs.size).toBe(1);
    expect(kept()?.report).toEqual(REVIEW_ONLY);
  });

  it('sends no ask when the person leaves while the phone sends what it has not sent', async () => {
    database().transaction((tx) =>
      enqueue(tx, { entity: 'workout', entityId: 'w1', op: 'add', data: { id: 'w1' } }),
    );
    const sending = Promise.withResolvers<void>();
    const sent = Promise.withResolvers<Answer>();
    server({
      sync: () => {
        sending.resolve();
        return sent.promise;
      },
      review: () => ok(REVIEW_ONLY),
    });
    const left = open(true);
    await sending.promise;
    left.stop();
    sent.resolve(synced());
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(posts()).toEqual([]);
  });

  it('lets the ask reach the server when the person leaves while it is sent', async () => {
    const sending = Promise.withResolvers<void>();
    const sent = Promise.withResolvers<Answer>();
    let aborted = false;
    server({
      review: (init) => {
        init?.signal?.addEventListener('abort', () => {
          aborted = true;
        });
        sending.resolve();
        return sent.promise;
      },
    });
    const left = open(true);
    await sending.promise;
    left.stop();
    sent.resolve(ok(''));
    await drained();
    expect(aborted).toBe(false);
  });

  it('rides out a poll the server fails or turns away for a moment', async () => {
    server({
      review: () => ok(''),
      job: job(
        () => refused(503),
        () => refused(429, { error: 'wait a minute' }),
        writtenJob,
      ),
    });
    expect((await settled(open(true))).value).toEqual({ open: 'shown' });
    expect(kept()?.report).toEqual(REVIEW_ONLY);
    expect(polls()).toHaveLength(3);
  });

  const offline = () => Promise.reject(new TypeError('Network'));

  it('rides out a poll that fails', async () => {
    server({
      review: () => ok(''),
      job: job(offline, () => ok({ status: 'written', report: REVIEW_ONLY })),
    });
    expect((await settled(open(true))).value).toEqual({ open: 'shown' });
    expect(kept()?.report).toEqual(REVIEW_ONLY);
  });

  it('gives up with the failure once polls have failed for two minutes since the first failure', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    fake.reachable.mockReturnValue(false);
    server({
      review: () => ok(''),
      job: job(...Array<Route>(5).fill(later(running)), later(offline)),
    });
    const done = await settled(open(true));
    vi.useRealTimers();
    expect(done.value).toEqual({ open: 'start' });
    expect(done.context.problem).toBe('offline');
    expect(polls()).toHaveLength(10);
  });

  it('counts no time without polls as failing, so one failed poll after the app was hidden rides out', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const hidden = () => {
      vi.setSystemTime(Date.now() + 3 * 60_000);
      return offline();
    };
    server({ review: () => ok(''), job: job(running, hidden, writtenJob) });
    const done = await settled(open(true));
    vi.useRealTimers();
    expect(done.value).toEqual({ open: 'shown' });
    expect(kept()?.report).toEqual(REVIEW_ONLY);
  });

  it('stops at once when the server refuses a poll', async () => {
    server({ review: () => ok(''), job: () => refused(402) });
    expect((await settled(open(true))).value).toBe('locked');
    expect(polls()).toHaveLength(1);
  });
});

describe('following a job after the person leaves', () => {
  const polls = () =>
    calls().filter((call) => call.includes('/coach/job/') && jobs.has(jobOf(call)));
  const running = () => ok({ status: 'running' });
  const keeps = () => vi.mocked(keepReport).mock.calls.length;

  async function leaves(news: 'review' | 'plan', end: Route) {
    const asked = Promise.withResolvers<void>();
    let ends = 0;
    let answer: Route = running;
    server({
      review: () => ok(''),
      next: () => ok(''),
      job: (init) => {
        asked.resolve();
        if (answer === end) ends += 1;
        return answer(init);
      },
    });
    const actor = asks[news]();
    await asked.promise;
    actor.stop();
    answer = end;
    await vi.waitFor(() => expect(ends).toBe(1));
    await drained();
    expect(following.getSnapshot().children).toEqual({});
  }

  it.each([
    ['review', REVIEW_ONLY],
    ['plan', FULL],
  ] as const)(
    'keeps the %s that ends after the screen stopped, and marks it as news',
    async (news, report) => {
      await leaves(news, () => ok({ status: 'written', report }));
      expect(kept()?.report).toEqual(report);
      expect(kept()?.news).toBe(news);
      expect(ready).not.toHaveBeenCalled();
    },
  );

  it.each([
    ['review', 'failed', null],
    ['review', 'refused', null],
    ['plan', 'failed', REVIEW_ONLY],
    ['plan', 'refused', REVIEW_ONLY],
  ] as const)(
    'writes nothing for a %s job that ends %s after the screen stopped',
    async (news, status, report) => {
      await leaves(news, () => ok({ status }));
      expect(kept()?.report ?? null).toEqual(report);
      expect(kept()?.news ?? null).toBeNull();
    },
  );

  it.each([
    ['review', REVIEW_ONLY],
    ['plan', FULL],
  ] as const)(
    'keeps the %s and marks it as news when the screen stops as the job ends',
    async (news, report) => {
      let answer: Route = running;
      server({ review: () => ok(''), next: () => ok(''), job: (init) => answer(init) });
      const actor = asks[news]();
      await waitFor(following, (state) => state.context.jobs.length === 1);
      const watch = following.subscribe((state) => {
        if (state.context.jobs.length === 0) actor.stop();
      });
      answer = () => ok({ status: 'written', report });
      await vi.waitFor(() => expect(actor.getSnapshot().status).toBe('stopped'));
      await drained();
      watch.unsubscribe();
      expect(kept()).toMatchObject({ report, news });
      expect(ready).not.toHaveBeenCalled();
    },
  );

  it('writes nothing and leaves no news for a result the phone already keeps', async () => {
    await leaves('plan', () => {
      keepReport(FULL);
      vi.mocked(keepReport).mockClear();
      return ok({ status: 'written', report: FULL });
    });
    expect(keeps()).toBe(0);
    expect(kept()).toMatchObject({ report: FULL, news: null });
  });

  it('drops a late plan for an older review, keeping the newer review without news', async () => {
    const newer = { ...MINIMAL, next: null };
    await leaves('plan', () => {
      keepReport(newer);
      return ok({ status: 'written', report: FULL });
    });
    expect(kept()).toMatchObject({ report: newer, news: null });
  });

  it.each([
    ['the old plan', ['plan-old', 'review-new'], OLD_PLAN],
    ['the new review', ['review-new', 'plan-old'], 'dropped'],
  ] as const)(
    'keeps the new review and its news when it and an old plan end at once, %s first',
    async (_, order, plan) => {
      keepReport(OLD);
      const newer = { ...MINIMAL, next: null };
      const ends = new Map<string, PromiseWithResolvers<Answer>>(
        order.map((job) => [job, Promise.withResolvers<Answer>()]),
      );
      jobs.set('plan-old', ok(OLD_PLAN));
      jobs.set('review-new', ok(newer));
      server({ job: (_, id = '') => ends.get(id)?.promise ?? refused(404) });
      const session = sessionNow();
      const answers = Promise.all([
        followed(following, { job: 'plan-old', news: 'plan', session }),
        followed(following, { job: 'review-new', news: 'review', session }),
      ]);
      await vi.waitFor(() => expect(polls()).toHaveLength(2));
      for (const job of order)
        ends.get(job)?.resolve(ok({ status: 'written', report: jobs.get(job)?.data }));
      expect(await answers).toEqual([plan, newer]);
      expect(kept()).toMatchObject({ report: newer, news: 'review' });
    },
  );

  it('drops a result that arrives after the person signed out', async () => {
    await leaves('plan', () => {
      markSignedOut();
      return ok({ status: 'written', report: FULL });
    });
    expect(kept()).toMatchObject({ report: REVIEW_ONLY, news: null });
  });

  it('lets two screens on one job share one follower, keep its result once, and each say it is ready', async () => {
    keepReport(REVIEW_ONLY);
    vi.mocked(keepReport).mockClear();
    jobs.set('next-shared', ok(FULL));
    server({
      read: () => ok(REVIEW_ONLY),
      running: () => ({ review: null, next: 'next-shared' }),
      job: () => (polls().length < 3 ? running() : ok({ status: 'written', report: FULL })),
    });
    const [one, two] = [open(), open()];
    await waitFor(one, (state) => state.matches('building'));
    await waitFor(two, (state) => state.matches('building'));
    await Promise.all([settled(one), settled(two)]);
    expect(one.getSnapshot().value).toEqual({ open: 'shown' });
    expect(two.getSnapshot().value).toEqual({ open: 'shown' });
    expect(polls()).toHaveLength(3);
    expect(keeps()).toBe(1);
    expect(ready.mock.calls).toEqual([['next'], ['next']]);
    expect(kept()).toMatchObject({ report: FULL, news: null });
  });

  it('clears the news when the coach opens', () => {
    keepReport(FULL, 'plan');
    server({ read: () => ok(FULL) });
    open();
    expect(kept()).toMatchObject({ report: FULL, news: null });
  });
});

describe('adding the picked suggestions', () => {
  it('creates and joins each one as a challenge from the coach, marking it added', () => {
    keepReport(FULL);
    expect(addPicked(FULL, [0, 2], TODAY)).toEqual({ added: 2, failed: false });
    expect(Object.keys(kept()?.started ?? {})).toEqual(['0', '2']);
    const made = db().select().from(challenges).all();
    expect(
      made.map(({ id, origin }) => ({ id, origin })).sort((a, b) => a.id.localeCompare(b.id)),
    ).toEqual(
      [kept()?.started[0], kept()?.started[2]]
        .map((id) => ({ id, origin: 'coach' }))
        .sort((a, b) => String(a.id).localeCompare(String(b.id))),
    );
  });

  it('adds each pick once, however often it is asked to', () => {
    keepReport(FULL);
    expect(addPicked(FULL, [0], TODAY)).toEqual({ added: 1, failed: false });
    expect(addPicked(FULL, [0, 2], TODAY)).toEqual({ added: 1, failed: false });
    expect(addPicked(FULL, [0, 2], TODAY)).toEqual({ added: 0, failed: false });
    expect(db().select().from(challenges).all()).toHaveLength(2);
  });

  it('adds nothing for a report without a plan', () => {
    keepReport(REVIEW_ONLY);
    expect(addPicked(REVIEW_ONLY, [0], TODAY)).toEqual({ added: 0, failed: true });
    expect(db().select().from(challenges).all()).toEqual([]);
  });
});

describe('looking without writing', () => {
  const looked = async (load: () => Promise<Look>) => {
    const actor = createActor(look, { input: { load } });
    actor.start();
    return waitFor(actor, (state) => state.matches('shown') || state.matches('stuck'));
  };

  it('shows the month to everyone, after sending what this phone has not sent', async () => {
    database().transaction((tx) =>
      enqueue(tx, { entity: 'workout', entityId: 'w1', op: 'add', data: { id: 'w1' } }),
    );
    server({ month: () => ok(MONTH) });
    const done = await looked(thisMonth);
    expect(done.context.look).toEqual({ kind: 'month', month: MONTH });
    expect(calls()).toEqual([
      expect.stringMatching(/^POST .*\/sync$/),
      expect.stringMatching(/^GET .*\/coach\/month\?today=\d{4}-\d{2}-\d{2}$/),
    ]);
  });

  it('says how many days were trained when there are too few for a month', async () => {
    server({ month: () => refused(409, { error: 'too few', trainedDays: 2, needed: 3 }) });
    expect((await looked(thisMonth)).context.look).toEqual({ kind: 'few', trained: 2 });
  });

  it('reads all time, and a past review by its id', async () => {
    server({ history: () => ok(HISTORY), past: () => ok(FULL) });
    expect((await looked(allTime)).context.look).toEqual({ kind: 'history', history: HISTORY });
    expect((await looked(pastReview('r 1'))).context.look).toEqual({
      kind: 'report',
      report: FULL,
    });
    expect(calls().at(-1)).toMatch(/\/coach\/review\/r%201$/);
  });

  it.each([
    ['all time without Pro', allTime, () => refused(402), { kind: 'locked' }],
    ['a review that is gone', pastReview('gone'), () => refused(404), { kind: 'missing' }],
  ] as const)('lands %s in its own view', async (_, load, answer, shown) => {
    server({ history: answer, past: answer });
    expect((await looked(load)).context.look).toEqual(shown);
  });

  it('reads all time again when told to, also after it failed, showing the history it has until the new one arrives', async () => {
    const newer = Promise.withResolvers<Answer>();
    const newest = { ...HISTORY, reviews: [] };
    const answers = [refused(500), refused(500), ok(HISTORY), newer.promise];
    server({ history: () => answers.shift() ?? ok(HISTORY) });
    const actor = createActor(look, { input: { load: allTime } }).start();
    await waitFor(actor, (state) => state.matches('failing'));
    actor.send({ type: 'reload' });
    await waitFor(actor, (state) => state.matches('stuck'));
    actor.send({ type: 'reload' });
    await waitFor(actor, (state) => state.matches('shown'));
    actor.send({ type: 'reload' });
    expect(actor.getSnapshot().context.look).toEqual({ kind: 'history', history: HISTORY });
    newer.resolve(ok(newest));
    const done = await waitFor(actor, (state) => state.matches('shown'));
    expect(done.context.look).toEqual({ kind: 'history', history: newest });
    expect(calls()).toHaveLength(4);
  });

  it('gets stuck on a failure or an answer that does not read, and tries again', async () => {
    const answers = [refused(500), ok({ months: 'none' }), ok(HISTORY)];
    server({ history: () => answers.shift() ?? ok(HISTORY) });
    const actor = createActor(look, { input: { load: allTime } });
    actor.start();
    let done = await waitFor(actor, (state) => state.matches('stuck'));
    expect(done.context.problem).toBe('failed');
    actor.send({ type: 'retry' });
    await waitFor(actor, (state) => state.matches('loading'));
    done = await waitFor(actor, (state) => state.matches('stuck'));
    actor.send({ type: 'retry' });
    done = await waitFor(actor, (state) => state.matches('shown'));
    expect(done.context.look).toEqual({ kind: 'history', history: HISTORY });
  });
});
