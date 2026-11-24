import { createActor, waitFor } from 'xstate';
import { beforeEach, describe, expect, it, vi } from 'vite-plus/test';

import { FULL, FULL_NEXT, HISTORY, MINIMAL, MONTH, REVIEW_ONLY } from './__fixtures__/reports';
import { addPicked, coach } from './coach';
import { entryOf } from './entry';
import { allTime, look, pastReview, thisMonth, type Look } from './look';
import type { Report } from './report';
import { kept, keepReport, keepStarted } from './store';
import { db, migrateDatabase } from '@/storage/__fixtures__/database';
import { db as database } from '@/storage/database';
import { writeAccount } from '@/storage/account';
import { enqueue } from '@/storage/outbox';
import { challenges, challengeVersions, outbox, runs, settings } from '@/storage/schema';

type Init = { method?: string; body?: object };
type Answer = { data: unknown; error: null } | { data: null; error: object };
const fake = vi.hoisted(() => ({
  fetch: vi.fn<(url: string, init?: Init) => Promise<unknown>>(),
  reachable: vi.fn(() => true),
}));
vi.mock('expo', () => ({ uuid: { v4: () => crypto.randomUUID() } }));
vi.mock('expo-constants', () => ({ default: {} }));
vi.mock('@/account/auth-client', () => ({ authClient: { $fetch: fake.fetch } }));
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

const ok = (data: unknown): Answer => ({ data, error: null });
const refused = (status: number, body: object = {}): Answer => ({
  data: null,
  error: { ...body, status, statusText: '' },
});

type Route = (init?: Init) => Answer | Promise<Answer>;
const nothing = () => ok('');

function server({
  read = nothing,
  review = nothing,
  next = nothing,
  month = nothing,
  history = nothing,
  past = nothing,
}: Record<string, Route>) {
  fake.fetch.mockImplementation(async (url, init) => {
    if (url.endsWith('/sync')) return ok({ results: [{ ok: true }] });
    if (url.endsWith('/coach/next')) return next(init);
    if (url.includes('/coach/month?')) return month(init);
    if (url.endsWith('/coach/history')) return history(init);
    if (url.includes('/coach/review/')) return past(init);
    return init?.method === 'POST' ? review(init) : read(init);
  });
}

const calls = () => fake.fetch.mock.calls.map(([url, init]) => `${init?.method ?? 'GET'} ${url}`);
const GET_REVIEW = expect.stringMatching(/^GET .*\/coach\/review$/);

const TODAY = '2026-11-23';
const THREE_DAYS = ['2026-11-18', '2026-11-20', '2026-11-22'];
const OLD = { ...REVIEW_ONLY, writtenOn: '2026-10-20' };
const OLD_PLAN = { ...FULL, writtenOn: '2026-10-20' };

function open(write = false, alive: string[] = THREE_DAYS) {
  const entryFor = (one: Report | null) =>
    entryOf({ paid: true, alive, report: one, today: TODAY });
  const actor = createActor(coach, { input: { write, entryFor } });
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
    expect(calls().slice(0, 3)).toEqual([
      GET_REVIEW,
      expect.stringMatching(/^POST .*\/sync$/),
      expect.stringMatching(/^POST .*\/coach\/review$/),
    ]);
    expect(fake.fetch.mock.calls[2][1]?.body).toEqual({ today: '2026-11-23' });
    expect(kept()).toEqual({ report: REVIEW_ONLY, started: {}, profile: null });
    expect(calls().some((call) => call.endsWith('/coach/next'))).toBe(false);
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
    expect(sent?.[1]?.body).toEqual({ profile: FULL_NEXT.profile });
    expect(kept()?.report).toEqual(FULL);
  });

  it('lands a plan asked for right after the review that fails on the questions, with the review kept', async () => {
    keepReport(OLD_PLAN);
    server({ read: () => ok(OLD_PLAN), review: () => ok(REVIEW_ONLY), next: () => refused(500) });
    const done = await settled(open(true));
    expect(done.value).toEqual({ open: 'asking' });
    expect(done.context.problem).toBe('failed');
    expect(done.context.answers).toEqual(FULL_NEXT.profile);
    expect(kept()?.report).toEqual(REVIEW_ONLY);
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
    expect(sent?.[1]).toMatchObject({ method: 'POST', body: { profile: FULL_NEXT.profile } });
    expect(kept()).toEqual({ report: FULL, started: {}, profile: FULL_NEXT.profile });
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
    },
  );

  it('does not call a refused send of the outbox the review limit', async () => {
    database().transaction((tx) =>
      enqueue(tx, { entity: 'workout', entityId: 'w1', op: 'add', data: { id: 'w1' } }),
    );
    fake.fetch.mockImplementation(async (url, init) => {
      if (url.endsWith('/sync')) return refused(429, { error: 'sent all it may today' });
      return init?.method === 'POST' ? ok(MINIMAL) : ok('');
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
