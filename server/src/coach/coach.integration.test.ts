import * as Sentry from '@sentry/cloudflare';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test';

import { create, done, join, leave, push, set } from '../__fixtures__/outbox';
import { call, coach, env, revenuecat, someone } from '../__fixtures__/worker';
import { runJobs, workflow } from '../__fixtures__/workflow';
import { deleteAccount, mergeAccount } from '../account/store';
import { open } from '../db/db';
import { latestRow, monthOf } from './store';
import { kept } from './workflow';
import { jobSchema, latestSchema, startedSchema, type Job } from '@/coach/job';
import { readReport } from '@/coach/report';

vi.mock('@sentry/cloudflare', async (original) => ({
  ...(await original<typeof Sentry>()),
  captureMessage: vi.fn(),
  captureException: vi.fn(),
}));
vi.mock('./store', async (original) => {
  const store = await original<typeof import('./store')>();
  return { ...store, monthOf: vi.fn(store.monthOf), latestRow: vi.fn(store.latestRow) };
});

const YEAR = 365 * 86_400_000;
const NOW = Date.parse('2026-11-12T12:00:00Z');

const profile = { goal: 'habit', daysAWeek: 3, minutes: 20, avoid: ['burpee'] };
const review = {
  summary: 'You trained 3 days in a row.',
  shape: 'Squats held where they were.',
  stronger: [],
  same: [{ exercise: 'squat', text: 'You did 10 in every set.', chart: 'none' }],
  weaker: [],
  focus: 'More days',
  remember: 'Squats feel fine. Three days a week suits you.',
};
const aboutLunges = {
  ...review,
  same: [{ exercise: 'lunge', text: 'You did 10.', chart: 'none' }],
};
const squats = {
  name: 'Squats, three days',
  days: 30,
  plan: {
    shape: 'rounds',
    rounds: 3,
    steps: [{ exercise: 'squat', amount: 10, growTo: null, test: false }],
  },
  rest: 60,
  why: 'The same 10 squats, on more days.',
};
const next = { suggestions: [squats] };
const burpees = {
  suggestions: [
    {
      ...squats,
      plan: {
        ...squats.plan,
        steps: [
          ...squats.plan.steps,
          { exercise: 'burpee', amount: 10, growTo: null, test: false },
        ],
      },
    },
  ],
};

const utcToday = () => new Date().toISOString().slice(0, 10);
const post = (path: string, cookie: string, body: unknown) =>
  call(path, {
    method: 'POST',
    headers: { cookie, 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
const ask = (cookie: string, body: object = { today: utcToday() }) =>
  post('/coach/review', cookie, { job: crypto.randomUUID(), ...body });
const get = (path: string, cookie: string) => call(path, { headers: { cookie } });
const latest = (cookie: string) => get('/coach/review', cookie);
const latestOf = async (cookie: string) => latestSchema.parse(await (await latest(cookie)).json());
const shownReview = async (cookie: string) => readReport((await latestOf(cookie)).report)?.id;
const plan = async (cookie: string, body: object = { profile }) =>
  post('/coach/next', cookie, {
    job: crypto.randomUUID(),
    review: await shownReview(cookie),
    ...body,
  });
const IDLE = { review: null, next: null };

async function jobOf(response: Response) {
  expect(response.status).toBe(202);
  return startedSchema.parse(await response.json()).job;
}
const polled = (cookie: string, job: string) => get(`/coach/job/${job}`, cookie);
const statusOf = async (cookie: string, job: string) =>
  jobSchema.parse(await (await polled(cookie, job)).json());
async function finished(cookie: string, response: Response | Promise<Response>) {
  const job = await jobOf(await response);
  await runJobs(env);
  return statusOf(cookie, job);
}
const reviewed = (cookie: string, body?: object) => finished(cookie, ask(cookie, body));
const planned = (cookie: string, body?: object) => finished(cookie, plan(cookie, body));
const reportOf = (job: Job) => (job.status === 'written' ? readReport(job.report) : null);
const gatewayDown = () =>
  Response.json(
    { error: { message: 'bad request', type: 'invalid_request_error' } },
    { status: 400 },
  );

async function pro(name: string, paid = true) {
  const { cookie, id } = await someone(name);
  revenuecat.customers.set(id, paid ? Date.now() + YEAR : 'none');
  return { cookie, id };
}

async function trained(prefix: string, days: string[], paid = true) {
  const { cookie, id } = await pro(prefix, paid);
  await push(
    cookie,
    days.map((day, i) => done(`${prefix}-${i}`, null, [`${prefix}-${i}-set`], { day })),
  );
  return { cookie, id };
}
const threeDays = (prefix: string, paid = true) =>
  trained(prefix, ['2026-11-09', '2026-11-10', '2026-11-11'], paid);

const requestIn = (body = '') => JSON.parse(JSON.parse(body).input[1].content[0].text);
const rowIds = (id: string) =>
  env.DB.prepare('select id from coach_reviews where user_id = ? order by id')
    .bind(id)
    .all<{ id: number }>()
    .then(({ results }) => results.map((row) => String(row.id)));
const stored = (id: string) =>
  env.DB.prepare('select written_on, next from coach_reviews where user_id = ? order by id')
    .bind(id)
    .all()
    .then(({ results }) => results);
const jobsOf = (id: string) =>
  env.DB.prepare(
    'select kind, status, review_id is not null as review, finished_at is not null as finished from coach_jobs where user_id = ? order by rowid',
  )
    .bind(id)
    .all()
    .then(({ results }) => results);

describe('coach: the look back at the last 30 days', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'], now: NOW });
    coach.asked = [];
    coach.answers = [];
    workflow.instances.clear();
  });
  afterEach(() => vi.useRealTimers());

  it('writes a report the phone can read without asking anything, keeps it, and shows it again', async () => {
    const { cookie, id } = await threeDays('cw1');
    expect(await latestOf(cookie)).toEqual({ report: null, running: IDLE });
    coach.answers = [review];

    const job = await jobOf(await ask(cookie));
    expect(await statusOf(cookie, job)).toEqual({ status: 'running' });
    expect(coach.asked).toEqual([]);
    await runJobs(env);
    const answer = await statusOf(cookie, job);
    expect(answer.status).toBe('written');
    const report = reportOf(answer);
    expect(report).toEqual({
      id: expect.any(Number),
      writtenOn: '2026-11-12',
      month: expect.objectContaining({ from: '2026-10-14', to: '2026-11-12', trainedDays: 3 }),
      review,
      next: null,
    });
    expect(Object.keys(requestIn(coach.asked[0]))).toEqual(['month', 'before']);

    expect(await stored(id)).toEqual([{ written_on: '2026-11-12', next: null }]);
    expect(await jobsOf(id)).toEqual([
      { kind: 'review', status: 'written', review: 1, finished: 1 },
    ]);
    expect(await latestOf(cookie)).toEqual({ report, running: IDLE });
  });

  it('asks again when the answer does not hold up against the data, and after three shows nothing', async () => {
    const { cookie, id } = await threeDays('cw3');
    coach.answers = [aboutLunges, review];
    expect((await reviewed(cookie)).status).toBe('written');
    expect(coach.asked).toHaveLength(2);
    expect(JSON.parse(coach.asked[1]).input[2].content[0].text).toContain(
      'lunge is not in the data',
    );

    coach.answers = [aboutLunges, aboutLunges, aboutLunges];
    expect(await reviewed(cookie)).toEqual({ status: 'refused' });
    expect(coach.asked).toHaveLength(5);
    expect(await stored(id)).toHaveLength(1);
  });

  it('asks nothing for an account without Pro, a day that does not fit, or too few days', async () => {
    const free = await threeDays('cw4', false);
    coach.answers = [review];
    expect((await ask(free.cookie)).status).toBe(402);
    expect((await latest(free.cookie)).status).toBe(402);
    expect((await polled(free.cookie, crypto.randomUUID())).status).toBe(402);

    const member = await threeDays('cw5');
    for (const body of [{}, { today: '2026-11-10' }, { today: '2026-11-14' }, { today: 'today' }])
      expect((await ask(member.cookie, body)).status, JSON.stringify(body)).toBe(400);

    const twoDays = await trained('cw6', ['2026-11-10', '2026-10-13', '2026-11-11']);
    const tooFew = await ask(twoDays.cookie);
    expect(tooFew.status).toBe(409);
    expect(await tooFew.json()).toEqual({
      error: 'the coach needs more training days',
      trainedDays: 2,
      needed: 3,
    });
    expect(coach.asked).toEqual([]);
  });

  it('writes 5 reviews an account a UTC day, whatever day the phone is on', async () => {
    const { cookie } = await threeDays('cw7');
    coach.answers = Array.from({ length: 6 }, () => review);
    for (let i = 0; i < 5; i += 1) expect((await reviewed(cookie)).status).toBe('written');
    const sixth = await ask(cookie);
    expect(sixth.status).toBe(429);
    expect(await sixth.json()).toEqual({
      error: 'this account has had all its reviews for today',
      limit: 'daily',
    });
    expect(coach.asked).toHaveLength(5);

    vi.setSystemTime(Date.parse('2026-11-13T00:00:01Z'));
    expect((await reviewed(cookie, { today: '2026-11-12' })).status).toBe('written');
  });

  it('counts refused reviews against the day, but not one that failed', async () => {
    const { cookie, id } = await threeDays('cw8');
    coach.answers = [gatewayDown(), aboutLunges, aboutLunges, aboutLunges];
    expect(await reviewed(cookie)).toEqual({ status: 'failed' });
    expect(await reviewed(cookie)).toEqual({ status: 'refused' });
    coach.answers = Array.from({ length: 4 }, () => review);
    for (let i = 0; i < 4; i += 1) expect((await reviewed(cookie)).status).toBe('written');
    expect((await ask(cookie)).status).toBe(429);
    expect(coach.asked).toHaveLength(8);
    expect(await stored(id)).toHaveLength(4);
    expect((await jobsOf(id)).map((job) => job.status)).toEqual([
      'failed',
      'refused',
      'written',
      'written',
      'written',
      'written',
    ]);
  });

  it("counts the phone's own day, which may be ahead of UTC", async () => {
    vi.setSystemTime(Date.parse('2026-11-12T19:00:00Z'));
    const { cookie } = await trained('cw9', ['2026-11-11', '2026-11-12', '2026-11-13']);
    coach.answers = [review];
    const answer = await reviewed(cookie, { today: '2026-11-13' });
    expect(answer.status).toBe('written');
    expect(reportOf(answer)).toMatchObject({
      writtenOn: '2026-11-13',
      month: { from: '2026-10-15', to: '2026-11-13', trainedDays: 3 },
    });
  });

  it('tells the coach about a challenge left as too hard before any workout of it', async () => {
    const { cookie } = await pro('cw10');
    await push(cookie, [
      create('cw10-c', 'cw10-v'),
      join('cw10-r', 'cw10-c'),
      leave('cw10-r', 'too_hard'),
      ...['2026-11-09', '2026-11-10', '2026-11-11'].map((day, i) =>
        done(`cw10-${i}`, null, [`cw10-${i}-set`], { day }),
      ),
    ]);
    coach.answers = [review];
    expect((await reviewed(cookie)).status).toBe('written');
    expect(requestIn(coach.asked[0]).month.challenges).toEqual([
      {
        name: 'Morning squats',
        days: 30,
        dailyTotal: false,
        startedOn: '2026-11-10',
        trainedDays: 0,
        workouts: 0,
        felt: { easy: 0, okay: 0, hard: 0 },
        leftOn: '2026-11-11',
        leftBecause: 'too_hard',
        plan: [{ steps: [{ exercise: 'squat', goal: { type: 'reps', n: 10 } }], rounds: 3 }],
        asked: { squat: { set: 10, day: 30 } },
      },
    ]);
  });
});

describe("coach: the next month's challenges", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'], now: NOW });
    coach.asked = [];
    coach.answers = [];
    workflow.instances.clear();
  });
  afterEach(() => vi.useRealTimers());

  it('writes challenges for the review the person sees, from the month as of that review, and keeps them on it', async () => {
    const { cookie, id } = await threeDays('cn1');
    coach.answers = [review];
    const looked = reportOf(await reviewed(cookie));

    vi.setSystemTime(NOW + 86_400_000);
    await push(cookie, [done('cn1-late', null, ['cn1-late-set'], { day: '2026-11-07' })]);
    coach.answers = [next];
    const answer = await planned(cookie);
    expect(answer.status).toBe('written');
    const report = reportOf(answer);
    expect(report).toEqual({ ...looked, next: { ...next, profile } });

    const asked = requestIn(coach.asked[1]);
    expect(asked).toMatchObject({
      profile,
      review: {
        focus: 'More days',
        stronger: [],
        same: ['squat'],
        weaker: [],
        remember: 'Squats feel fine. Three days a week suits you.',
      },
      before: null,
    });
    expect(asked.month.to).toBe('2026-11-12');
    expect(asked.month.trainedByWeekday).toEqual(looked?.month.trainedByWeekday);

    expect(await stored(id)).toEqual([
      { written_on: '2026-11-12', next: JSON.stringify({ ...next, profile }) },
    ]);
    expect(readReport((await latestOf(cookie)).report)).toEqual(report);
  });

  it('replaces the challenges when asked again with other answers, and counts every ask', async () => {
    const { cookie, id } = await threeDays('cn2');
    coach.answers = [review, next];
    await reviewed(cookie);
    await planned(cookie);

    const fewer = { ...profile, daysAWeek: 4, avoid: [] };
    coach.answers = [burpees];
    const again = await planned(cookie, { profile: fewer });
    expect(reportOf(again)?.next).toEqual({ ...burpees, profile: fewer });
    expect(await stored(id)).toEqual([
      { written_on: '2026-11-12', next: JSON.stringify({ ...burpees, profile: fewer }) },
    ]);
    expect(await jobsOf(id)).toEqual([
      { kind: 'review', status: 'written', review: 1, finished: 1 },
      { kind: 'next', status: 'written', review: 1, finished: 1 },
      { kind: 'next', status: 'written', review: 1, finished: 1 },
    ]);
  });

  it('asks again when the challenges break a rule, and after three keeps the review without them', async () => {
    const { cookie, id } = await threeDays('cn3');
    coach.answers = [review, burpees, next];
    await reviewed(cookie);
    expect((await planned(cookie)).status).toBe('written');
    expect(JSON.parse(coach.asked[2]).input[2].content[0].text).toContain(
      'burpee is one they avoid',
    );

    coach.answers = [burpees, burpees, burpees];
    expect(await planned(cookie)).toEqual({ status: 'refused' });
    expect(await stored(id)).toEqual([
      { written_on: '2026-11-12', next: JSON.stringify({ ...next, profile }) },
    ]);
  });

  it("asks nothing for an account without Pro, answers that do not fit, or a review that is not the account's own", async () => {
    const free = await threeDays('cn4', false);
    const paywalled = { job: crypto.randomUUID(), profile, review: 1 };
    expect((await post('/coach/next', free.cookie, paywalled)).status).toBe(402);

    const other = await threeDays('cn10');
    coach.answers = [review];
    await reviewed(other.cookie);
    const theirs = { profile, review: Number((await rowIds(other.id))[0]) };
    const member = await threeDays('cn5');
    const none = await plan(member.cookie, theirs);
    expect(none.status).toBe(409);
    expect(await none.json()).toEqual({ error: 'the coach has no review to follow yet' });

    coach.answers = [review];
    await reviewed(member.cookie);
    const notTheirs = await plan(member.cookie, theirs);
    expect(notTheirs.status).toBe(409);
    expect(await notTheirs.json()).toEqual({ error: 'the coach has no review to follow yet' });
    for (const body of [
      {},
      { profile: { ...profile, daysAWeek: 1 } },
      { profile: { ...profile, minutes: 25 } },
      { profile: { ...profile, avoid: ['burpee', 'burpee'] } },
      { profile: { ...profile, avoid: ['side-squat'] } },
      { profile, review: undefined },
      { profile, review: 0 },
      { profile, review: -1 },
      { profile, review: 1.5 },
      { profile, review: '1' },
    ])
      expect((await plan(member.cookie, body)).status, JSON.stringify(body)).toBe(400);
    expect(coach.asked).toHaveLength(2);
    expect(await jobsOf(member.id)).toEqual([
      { kind: 'review', status: 'written', review: 1, finished: 1 },
    ]);
  });

  it('refuses a plan for a review a newer one replaced, writing nothing and using no try, and builds one for the newest', async () => {
    const { cookie, id } = await threeDays('cn11');
    coach.answers = [review, { ...review, focus: 'Longer holds' }];
    await reviewed(cookie);
    await reviewed(cookie);
    const [older, newest] = (await rowIds(id)).map(Number);
    const before = { jobs: await jobsOf(id), instances: workflow.instances.size };

    const refused = await plan(cookie, { profile, review: older });
    expect(refused.status).toBe(409);
    expect(await refused.json()).toEqual({ error: 'this account has a newer review', newer: true });
    expect(await jobsOf(id)).toEqual(before.jobs);
    expect(workflow.instances.size).toBe(before.instances);

    coach.answers = [next];
    const answer = await planned(cookie, { profile, review: newest });
    expect(reportOf(answer)).toMatchObject({
      id: newest,
      review: { focus: 'Longer holds' },
      next: { ...next, profile },
    });
    expect(await stored(id)).toEqual([
      { written_on: '2026-11-12', next: null },
      { written_on: '2026-11-12', next: JSON.stringify({ ...next, profile }) },
    ]);
  });

  it('writes challenges 5 times a review, and again for a new review', async () => {
    const { cookie } = await threeDays('cn6');
    coach.answers = [review, ...Array.from({ length: 5 }, () => next)];
    await reviewed(cookie);
    for (let i = 0; i < 5; i += 1) expect((await planned(cookie)).status).toBe('written');
    const sixth = await plan(cookie);
    expect(sixth.status).toBe(429);
    expect(await sixth.json()).toEqual({
      error: 'this review has had all its challenges',
      limit: 'daily',
    });
    expect(coach.asked).toHaveLength(6);

    coach.answers = [review, next];
    await reviewed(cookie);
    expect((await planned(cookie)).status).toBe('written');
  });

  it('gives the next review what the coach kept from the last one, challenges and answers included', async () => {
    const { cookie } = await threeDays('cn7');
    coach.answers = [review];
    await reviewed(cookie);

    vi.setSystemTime(NOW + 86_400_000);
    coach.answers = [{ ...review, focus: 'Longer holds' }];
    await reviewed(cookie);
    expect(requestIn(coach.asked[1]).before).toEqual({
      writtenOn: '2026-11-12',
      focus: 'More days',
      remember: 'Squats feel fine. Three days a week suits you.',
      next: null,
    });

    coach.answers = [next];
    await planned(cookie);
    expect(requestIn(coach.asked[2]).before.focus).toBe('More days');

    vi.setSystemTime(NOW + 2 * 86_400_000);
    coach.answers = [review];
    await reviewed(cookie);
    expect(requestIn(coach.asked[3]).before).toEqual({
      writtenOn: '2026-11-13',
      focus: 'Longer holds',
      remember: 'Squats feel fine. Three days a week suits you.',
      next: {
        suggestions: [{ name: 'Squats, three days', days: 30, plan: squats.plan }],
        profile,
      },
    });
  });

  it('keeps showing a kept report whose texts are longer than the coach may write now', async () => {
    const { cookie, id } = await threeDays('cn9');
    coach.answers = [review, next];
    await reviewed(cookie);
    await planned(cookie);
    const long =
      'Squats every training day, a few more each week, so the month ends stronger than it began, and the last week feels easy.';
    await env.DB.prepare(
      `update coach_reviews set review = json_set(review, '$.summary', ?), next = json_set(next, '$.suggestions[0].why', ?) where user_id = ?`,
    )
      .bind(long, long, id)
      .run();
    const [kept] = await rowIds(id);
    expect(await latestOf(cookie)).toMatchObject({
      report: { review: { summary: long }, next: { suggestions: [{ why: long }] } },
    });
    expect((await get(`/coach/review/${kept}`, cookie)).status).toBe(200);
    expect((await (await get('/coach/history', cookie)).json()).reviews).toHaveLength(1);

    coach.answers = [next];
    expect((await planned(cookie)).status).toBe('written');
  });

  it('shows nothing when the kept report no longer fits what the phone reads, and still builds on it', async () => {
    const { cookie, id } = await threeDays('cn8');
    coach.answers = [review, next];
    await reviewed(cookie);
    await planned(cookie);
    await env.DB.prepare(
      `update coach_reviews set review = json_remove(review, '$.shape'), month = json_remove(month, '$.trainedOn') where user_id = ?`,
    )
      .bind(id)
      .run();
    const [old] = await rowIds(id);
    expect(await latestOf(cookie)).toEqual({ report: null, running: IDLE });
    expect((await plan(cookie, { profile, review: Number(old) })).status).toBe(409);
    expect((await get(`/coach/review/${old}`, cookie)).status).toBe(404);
    expect((await (await get('/coach/history', cookie)).json()).reviews).toEqual([]);

    coach.answers = [review];
    await reviewed(cookie);
    expect(requestIn(coach.asked[2]).before).toEqual({
      writtenOn: '2026-11-12',
      focus: 'More days',
      remember: 'Squats feel fine. Three days a week suits you.',
      next: { suggestions: [{ name: 'Squats, three days', days: 30, plan: squats.plan }], profile },
    });
    const [, written] = await rowIds(id);
    expect((await (await get('/coach/history', cookie)).json()).reviews).toEqual([
      { id: written, writtenOn: '2026-11-12', trainedDays: 3, focus: 'More days' },
    ]);
  });
});

describe('coach: a job that writes in the background', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'], now: NOW });
    coach.asked = [];
    coach.answers = [];
    workflow.instances.clear();
    workflow.down = false;
  });
  afterEach(() => vi.useRealTimers());

  const instance = (job: string) => {
    const started = workflow.instances.get(job);
    if (!started) throw new Error(`no instance ${job}`);
    return started;
  };

  it('attaches a second tap to the running job of its kind, and runs a review and a plan side by side', async () => {
    const { cookie } = await threeDays('cj1');
    coach.answers = [review];
    await reviewed(cookie);
    coach.asked = [];
    const newer = { ...review, focus: 'Four days a week' };
    coach.answers = [newer, next];
    const [first, second] = await Promise.all([ask(cookie), ask(cookie)]);
    const job = await jobOf(first);
    expect(await jobOf(second)).toBe(job);
    const planning = await jobOf(await plan(cookie));
    expect(planning).not.toBe(job);
    expect(await jobOf(await plan(cookie))).toBe(planning);
    expect(await jobOf(await ask(cookie))).toBe(job);
    await runJobs(env);
    expect(coach.asked).toHaveLength(2);
    expect(reportOf(await statusOf(cookie, job))).toMatchObject({ review: newer, next: null });
    expect(reportOf(await statusOf(cookie, planning))).toMatchObject({
      review,
      next: { ...next, profile },
    });
  });

  it('tells the latest read which review and plan run for the review it shows, and names a dead one until a poll settles it', async () => {
    const { cookie, id } = await threeDays('cj25');
    coach.answers = [review];
    await reviewed(cookie);
    const writing = await jobOf(await ask(cookie));
    const planning = await jobOf(await plan(cookie));
    const shown = await latestOf(cookie);
    expect(readReport(shown.report)?.review).toEqual(review);
    expect(shown.running).toEqual({ review: writing, next: planning });

    instance(writing).status = 'errored';
    instance(planning).status = 'running';
    vi.setSystemTime(NOW + 31_000);
    expect((await latestOf(cookie)).running).toEqual({ review: writing, next: planning });
    expect(await statusOf(cookie, writing)).toEqual({ status: 'failed' });
    expect((await latestOf(cookie)).running).toEqual({ review: null, next: planning });
    expect(await jobsOf(id)).toMatchObject([{ status: 'written' }, { status: 'failed' }, {}]);

    coach.answers = [{ ...review, focus: 'Four days a week' }];
    await reviewed(cookie);
    const newer = await latestOf(cookie);
    expect(readReport(newer.report)?.review.focus).toBe('Four days a week');
    expect(newer.running).toEqual(IDLE);
    expect(await statusOf(cookie, planning)).toEqual({ status: 'running' });
  });

  it('reads the stored review and the running job without the Workflows API', async () => {
    const { cookie } = await threeDays('cj26');
    coach.answers = [review];
    await reviewed(cookie);
    const writing = await jobOf(await ask(cookie));
    vi.spyOn(env.COACH_JOBS, 'get').mockRejectedValue(
      new Error('workflows.api.error.internal_server'),
    );
    vi.setSystemTime(NOW + 31_000);
    const response = await latest(cookie);
    expect(response.status).toBe(200);
    const shown = latestSchema.parse(await response.json());
    expect(readReport(shown.report)?.review).toEqual(review);
    expect(shown.running).toEqual({ review: writing, next: null });
  });

  it('answers a written review job with its own review, not a newer one', async () => {
    const { cookie } = await threeDays('cj16');
    coach.answers = [review];
    const first = await jobOf(await ask(cookie));
    await runJobs(env);
    const newer = { ...review, focus: 'Four days a week' };
    coach.answers = [newer];
    expect(reportOf(await reviewed(cookie))?.review).toEqual(newer);
    expect(reportOf(await statusOf(cookie, first))?.review).toEqual(review);
  });

  it('a second phone can retry a lost response after the review it joined finishes', async () => {
    const { cookie } = await threeDays('cj-joined-retry');
    coach.answers = [review];
    const first = await jobOf(await ask(cookie));
    const job = crypto.randomUUID();
    const retry = () => ask(cookie, { job, today: utcToday() });
    expect(await jobOf(await retry())).toBe(first);

    await runJobs(env);
    expect((await statusOf(cookie, first)).status).toBe('written');
    expect(await jobOf(await retry())).toBe(first);
    await runJobs(env);
    expect(coach.asked).toHaveLength(1);

    const other = await pro('cj-joined-other');
    expect((await ask(other.cookie, { job, today: utcToday() })).status).toBe(400);
    expect((await plan(cookie, { job, profile })).status).toBe(400);
  });

  it.each([
    ['review', (cookie: string, job: string) => ask(cookie, { job, today: utcToday() })],
    ['plan', (cookie: string, job: string) => plan(cookie, { job, profile })],
  ])(
    'treats the same %s job id asked twice as one ask, while it runs and once written, and a new id as a new ask',
    async (kind, asked) => {
      const { cookie, id } = await threeDays(`cj27-${kind}`);
      coach.answers = [review];
      if (kind === 'plan') await reviewed(cookie);
      const before = { jobs: (await jobsOf(id)).length, instances: workflow.instances.size };
      coach.answers = [kind === 'review' ? review : next, kind === 'review' ? review : next];
      const mine = crypto.randomUUID();
      expect(await jobOf(await asked(cookie, mine))).toBe(mine);
      expect(await jobOf(await asked(cookie, mine))).toBe(mine);
      await runJobs(env);
      expect((await statusOf(cookie, mine)).status).toBe('written');
      expect(await jobOf(await asked(cookie, mine))).toBe(mine);
      expect(await jobsOf(id)).toHaveLength(before.jobs + 1);
      expect(workflow.instances.size).toBe(before.instances + 1);

      const fresh = crypto.randomUUID();
      expect(await jobOf(await asked(cookie, fresh))).toBe(fresh);
      await runJobs(env);
      expect((await statusOf(cookie, fresh)).status).toBe('written');
      expect(await jobsOf(id)).toHaveLength(before.jobs + 2);
    },
  );

  it('refuses a job id another account asked with, and writes nothing for it', async () => {
    const mine = await threeDays('cj28');
    const theirs = await threeDays('cj29');
    const job = crypto.randomUUID();
    expect(await jobOf(await ask(mine.cookie, { job, today: utcToday() }))).toBe(job);
    const taken = await ask(theirs.cookie, { job, today: utcToday() });
    expect(taken.status).toBe(400);
    expect(await jobsOf(theirs.id)).toEqual([]);
    expect(workflow.instances.size).toBe(1);
  });

  it('refuses a job id asked for the other kind of job, and starts nothing for it', async () => {
    const { cookie, id } = await threeDays('cj31');
    coach.answers = [review];
    await reviewed(cookie);
    const reviewJob = crypto.randomUUID();
    const planJob = crypto.randomUUID();
    expect(await jobOf(await ask(cookie, { job: reviewJob, today: utcToday() }))).toBe(reviewJob);
    expect(await jobOf(await plan(cookie, { job: planJob, profile }))).toBe(planJob);
    const before = { jobs: await jobsOf(id), instances: workflow.instances.size };
    expect((await plan(cookie, { job: reviewJob, profile })).status).toBe(400);
    expect((await ask(cookie, { job: planJob, today: utcToday() })).status).toBe(400);
    expect(await jobsOf(id)).toEqual(before.jobs);
    expect(workflow.instances.size).toBe(before.instances);
  });

  it('asks nothing without a job id that is a UUID', async () => {
    const { cookie, id } = await threeDays('cj30');
    coach.answers = [review];
    await reviewed(cookie);
    const shown = await shownReview(cookie);
    for (const job of [undefined, '', 'job-1', 42]) {
      const review = await post('/coach/review', cookie, { job, today: utcToday() });
      expect(review.status, String(job)).toBe(400);
      const next = await post('/coach/next', cookie, { job, profile, review: shown });
      expect(next.status, String(job)).toBe(400);
    }
    expect(await jobsOf(id)).toHaveLength(1);
  });

  it('shows a job only to its own account', async () => {
    const { cookie } = await threeDays('cj2');
    const job = await jobOf(await ask(cookie));
    const other = await pro('cj3');
    expect((await polled(other.cookie, job)).status).toBe(404);
    expect((await polled(cookie, crypto.randomUUID())).status).toBe(404);
    expect((await polled(cookie, job)).status).toBe(200);
  });

  it('fails a job whose model call fails, keeps nothing, and lets the next tap start again', async () => {
    const { cookie, id } = await threeDays('cj4');
    coach.answers = [gatewayDown()];
    const job = await jobOf(await ask(cookie));
    await runJobs(env);
    expect(await statusOf(cookie, job)).toEqual({ status: 'failed' });
    expect(instance(job).status).toBe('errored');
    expect(await stored(id)).toEqual([]);

    coach.answers = [review];
    const again = await jobOf(await ask(cookie));
    expect(again).not.toBe(job);
    await runJobs(env);
    expect((await statusOf(cookie, again)).status).toBe('written');
  });

  it('settles a job left running by an instance that ended or is gone, and waits on one still queued', async () => {
    const ended = await threeDays('cj5');
    const errored = await jobOf(await ask(ended.cookie));
    instance(errored).status = 'errored';
    vi.setSystemTime(NOW + 29_000);
    expect(await statusOf(ended.cookie, errored)).toEqual({ status: 'running' });
    vi.setSystemTime(NOW + 31_000);
    expect(await statusOf(ended.cookie, errored)).toEqual({ status: 'failed' });

    vi.setSystemTime(NOW);
    const gone = await threeDays('cj6');
    const missing = await jobOf(await ask(gone.cookie));
    workflow.instances.delete(missing);
    vi.setSystemTime(NOW + 31_000);
    const fresh = await jobOf(await ask(gone.cookie));
    expect(fresh).not.toBe(missing);
    expect(await statusOf(gone.cookie, missing)).toEqual({ status: 'failed' });

    vi.setSystemTime(NOW);
    const waiting = await threeDays('cj7');
    const queued = await jobOf(await ask(waiting.cookie));
    vi.setSystemTime(NOW + 14 * 60_000);
    expect(await statusOf(waiting.cookie, queued)).toEqual({ status: 'running' });
    expect(await jobOf(await ask(waiting.cookie))).toBe(queued);
    expect(instance(queued).status).toBe('queued');
  });

  it('stops and fails a job whose instance still runs past the ceiling, so it can never store and the next tap starts again', async () => {
    const { cookie, id } = await threeDays('cj10');
    const stuck = await jobOf(await ask(cookie));
    instance(stuck).status = 'running';
    vi.setSystemTime(NOW + 16 * 60_000);
    expect(await statusOf(cookie, stuck)).toEqual({ status: 'failed' });
    expect(instance(stuck).status).toBe('terminated');
    expect(Sentry.captureMessage).toHaveBeenCalledWith(expect.any(String), {
      level: 'error',
      extra: { job: stuck },
    });

    coach.answers = [review];
    const again = await jobOf(await ask(cookie));
    expect(again).not.toBe(stuck);
    await kept(open(env), stuck, {
      kind: 'review',
      writtenOn: '2026-11-12',
      month: '{}',
      review: JSON.parse(JSON.stringify(review)),
    });
    expect(await stored(id)).toEqual([]);
    await runJobs(env);
    expect((await statusOf(cookie, again)).status).toBe('written');
    expect(await stored(id)).toHaveLength(1);
  });

  it('fails the request and the job when the job cannot start, and the next tap starts one', async () => {
    const { cookie, id } = await threeDays('cj8');
    workflow.down = true;
    expect((await ask(cookie)).status).toBe(500);
    expect(await jobsOf(id)).toEqual([
      { kind: 'review', status: 'failed', review: 0, finished: 1 },
    ]);
    workflow.down = false;
    coach.answers = [review];
    expect((await reviewed(cookie)).status).toBe('written');
  });

  it('keeps one review however often the store runs, and none after the job failed', async () => {
    const { cookie, id } = await threeDays('cj9');
    const answer = {
      kind: 'review',
      writtenOn: '2026-11-12',
      month: '{}',
      review: JSON.parse(JSON.stringify(review)),
    } as const;
    const job = await jobOf(await ask(cookie));
    await kept(open(env), job, answer);
    await kept(open(env), job, answer);
    expect(await stored(id)).toHaveLength(1);
    expect(await statusOf(cookie, job)).toMatchObject({ status: 'written' });

    const late = await jobOf(await ask(cookie));
    instance(late).status = 'errored';
    vi.setSystemTime(NOW + 31_000);
    expect(await statusOf(cookie, late)).toEqual({ status: 'failed' });
    await kept(open(env), late, answer);
    expect(await stored(id)).toHaveLength(1);
  });

  it('keeps a newer plan when a plan job failed at the ceiling stores late', async () => {
    const { cookie, id } = await threeDays('cj17');
    coach.answers = [review];
    await reviewed(cookie);
    const late = await jobOf(await plan(cookie));
    instance(late).status = 'running';
    vi.setSystemTime(NOW + 16 * 60_000);
    expect(await statusOf(cookie, late)).toEqual({ status: 'failed' });
    coach.answers = [next];
    expect(reportOf(await planned(cookie))?.next).toEqual({ ...next, profile });
    const [reviewId] = await rowIds(id);
    await kept(open(env), late, {
      kind: 'next',
      reviewId: Number(reviewId),
      next: JSON.parse(JSON.stringify({ ...burpees, profile })),
    });
    expect(await stored(id)).toEqual([
      { written_on: '2026-11-12', next: JSON.stringify({ ...next, profile }) },
    ]);
  });

  it('at the ceiling fails the job by its row even when the Workflows API errs, and below it answers the error', async () => {
    const { cookie } = await threeDays('cj11');
    const stuck = await jobOf(await ask(cookie));
    const down = new Error('workflows.api.error.internal_server');
    vi.spyOn(env.COACH_JOBS, 'get').mockRejectedValue(down);
    vi.setSystemTime(NOW + 31_000);
    expect((await polled(cookie, stuck)).status).toBe(500);
    expect((await ask(cookie)).status).toBe(500);
    vi.setSystemTime(NOW + 16 * 60_000);
    expect(await statusOf(cookie, stuck)).toEqual({ status: 'failed' });
    expect(Sentry.captureException).toHaveBeenCalledWith(down);
    expect(await jobOf(await ask(cookie))).not.toBe(stuck);
  });

  const madeThenDropped = () => {
    const create = env.COACH_JOBS.create.bind(env.COACH_JOBS);
    vi.spyOn(env.COACH_JOBS, 'create').mockImplementationOnce(async (options) => {
      await create(options);
      throw new Error('the connection dropped');
    });
  };

  it('keeps a job whose instance was made although its create threw, and writes its answer', async () => {
    const { cookie, id } = await threeDays('cj12');
    madeThenDropped();
    coach.answers = [review];
    const job = await jobOf(await ask(cookie));
    await runJobs(env);
    expect(reportOf(await statusOf(cookie, job))?.review).toEqual(review);
    expect(await stored(id)).toHaveLength(1);
  });

  it('fails the request and the job when create threw and the instance cannot be found, and never asks the model', async () => {
    const { cookie, id } = await threeDays('cj19');
    madeThenDropped();
    vi.spyOn(env.COACH_JOBS, 'get').mockRejectedValueOnce(
      new Error('workflows.api.error.internal_server'),
    );
    coach.answers = [review];
    expect((await ask(cookie)).status).toBe(500);
    await runJobs(env);
    expect(coach.asked).toEqual([]);
    expect(await stored(id)).toEqual([]);
    expect(await jobsOf(id)).toEqual([
      { kind: 'review', status: 'failed', review: 0, finished: 1 },
    ]);
  });

  it('never asks the model for a job of an account deleted before it runs or while it reads the month', async () => {
    const before = await threeDays('cj13');
    await jobOf(await ask(before.cookie));
    await deleteAccount(open(env), before.id, '2026-11-12');
    await runJobs(env);

    const during = await threeDays('cj20');
    await jobOf(await ask(during.cookie));
    const { monthOf: month } = await vi.importActual<typeof import('./store')>('./store');
    vi.mocked(monthOf).mockImplementationOnce(async (...args) => {
      await deleteAccount(open(env), during.id, '2026-11-12');
      return month(...args);
    });
    coach.answers = [review, review];
    await runJobs(env);

    expect(coach.asked).toEqual([]);
    for (const account of [before.id, during.id]) {
      expect(await stored(account)).toEqual([]);
      expect(await jobsOf(account)).toEqual([
        { kind: 'review', status: 'failed', review: 0, finished: 1 },
      ]);
    }
  });

  it('never asks the model for a job of an account whose deletion failed after it was recorded', async () => {
    const stuck = await threeDays('cj30');
    await jobOf(await ask(stuck.cookie));
    const failing = {
      ...env,
      DB: new Proxy(env.DB, {
        get(db, key) {
          if (key === 'prepare') {
            return (query: string) => {
              if (query.startsWith('delete from "user"')) throw new Error('D1_ERROR: lost');
              return db.prepare(query);
            };
          }
          const value: unknown = Reflect.get(db, key);
          return typeof value === 'function' ? value.bind(db) : value;
        },
      }),
    };
    await expect(deleteAccount(open(failing), stuck.id, '2026-11-12')).rejects.toThrow(
      'delete from "user"',
    );
    coach.answers = [review];
    await runJobs(env);

    expect(coach.asked).toEqual([]);
    expect(await jobsOf(stuck.id)).toEqual([
      { kind: 'review', status: 'failed', review: 0, finished: 1 },
    ]);
  });

  it('starts a new plan job for the newest review when the running one plans an older review', async () => {
    const { cookie, id } = await threeDays('cj21');
    coach.answers = [review];
    await reviewed(cookie);
    const [older] = await rowIds(id);
    const old = await jobOf(await plan(cookie));
    instance(old).status = 'running';
    const newer = { ...review, focus: 'Four days a week' };
    coach.answers = [newer];
    await reviewed(cookie);

    const fresh = await jobOf(await plan(cookie));
    expect(fresh).not.toBe(old);
    expect(await statusOf(cookie, old)).toEqual({ status: 'failed' });
    await kept(open(env), old, {
      kind: 'next',
      reviewId: Number(older),
      next: JSON.parse(JSON.stringify({ ...burpees, profile })),
    });
    coach.answers = [next];
    await runJobs(env);
    expect(reportOf(await statusOf(cookie, fresh))).toMatchObject({
      review: newer,
      next: { ...next, profile },
    });
    expect(await stored(id)).toEqual([
      { written_on: '2026-11-12', next: null },
      { written_on: '2026-11-12', next: JSON.stringify({ ...next, profile }) },
    ]);
  });

  it('starts the plan for the newest review when the older plan it replaces ends before the replacement', async () => {
    const { cookie, id } = await threeDays('cj27');
    coach.answers = [review];
    await reviewed(cookie);
    const [older] = (await rowIds(id)).map(Number);
    const old = await jobOf(await plan(cookie));
    instance(old).status = 'running';
    coach.answers = [{ ...review, focus: 'Four days a week' }];
    await reviewed(cookie);
    vi.setSystemTime(NOW + 31_000);
    const lookup = env.COACH_JOBS.get.bind(env.COACH_JOBS);
    vi.spyOn(env.COACH_JOBS, 'get').mockImplementationOnce(async (job) => {
      await kept(open(env), old, {
        kind: 'next',
        reviewId: older,
        next: JSON.parse(JSON.stringify({ ...next, profile })),
      });
      return lookup(job);
    });

    const fresh = await jobOf(await plan(cookie));
    expect(fresh).not.toBe(old);
    const [, newer] = (await rowIds(id)).map(Number);
    expect(
      await env.DB.prepare('select review_id from coach_jobs where id = ?').bind(fresh).first(),
    ).toEqual({ review_id: newer });
    expect(await statusOf(cookie, old)).toMatchObject({ status: 'written' });
    expect(await jobsOf(id)).toEqual([
      { kind: 'review', status: 'written', review: 1, finished: 1 },
      { kind: 'next', status: 'written', review: 1, finished: 1 },
      { kind: 'review', status: 'written', review: 1, finished: 1 },
      { kind: 'next', status: 'running', review: 1, finished: 0 },
    ]);
  });

  it('refuses a late plan for an older review that finds a plan running for a newer one, and leaves that plan running', async () => {
    const { cookie, id } = await threeDays('cj26');
    coach.answers = [review];
    await reviewed(cookie);
    const [older] = (await rowIds(id)).map(Number);
    let running = '';
    const { latestRow: latestOf } = await vi.importActual<typeof import('./store')>('./store');
    vi.mocked(latestRow).mockImplementationOnce(async (...args) => {
      const row = await latestOf(...args);
      coach.answers = [{ ...review, focus: 'Four days a week' }];
      await reviewed(cookie);
      running = await jobOf(await plan(cookie));
      return row;
    });

    const late = await plan(cookie, { profile, review: older });
    expect(late.status).toBe(409);
    expect(await late.json()).toMatchObject({ newer: true });
    expect(await statusOf(cookie, running)).toEqual({ status: 'running' });
    expect(await jobsOf(id)).toEqual([
      { kind: 'review', status: 'written', review: 1, finished: 1 },
      { kind: 'review', status: 'written', review: 1, finished: 1 },
      { kind: 'next', status: 'running', review: 1, finished: 0 },
    ]);
  });

  it('refuses a plan the newest review has no tries left for, and leaves the plan running for an older review alone', async () => {
    const { cookie, id } = await threeDays('cj22');
    coach.answers = [review];
    await reviewed(cookie);
    const old = await jobOf(await plan(cookie));
    instance(old).status = 'running';
    coach.answers = [{ ...review, focus: 'Four days a week' }];
    await reviewed(cookie);
    const [, newest] = await rowIds(id);
    await env.DB.batch(
      [1, 2, 3, 4, 5].map((n) =>
        env.DB.prepare(
          "insert into coach_jobs (id, user_id, kind, status, review_id, created_at) values (?, ?, 'next', 'written', ?, ?)",
        ).bind(`cj22-${n}`, id, Number(newest), NOW),
      ),
    );

    expect((await plan(cookie)).status).toBe(429);
    expect(await statusOf(cookie, old)).toEqual({ status: 'running' });
  });

  it('asks nothing about a month read under the account a job had before it was linked to Google', async () => {
    const anon = await threeDays('cj23');
    const google = await pro('cj24');
    await jobOf(await ask(anon.cookie));
    const { monthOf: month } = await vi.importActual<typeof import('./store')>('./store');
    vi.mocked(monthOf).mockImplementationOnce(async (...args) => {
      await mergeAccount(open(env), anon.id, google.id);
      return month(...args);
    });
    coach.answers = [review];
    await runJobs(env).catch(() => {});

    expect(coach.asked).toHaveLength(0);
    expect(await stored(google.id)).toEqual([]);
  });

  const reviewJob = async (cookie: string) => jobOf(await ask(cookie));
  const planJob = async (cookie: string) => {
    coach.answers = [review];
    await reviewed(cookie);
    return jobOf(await plan(cookie));
  };
  it.each([
    ['review', 'write', reviewJob],
    ['review', 'store', reviewJob],
    ['plan', 'write', planJob],
    ['plan', 'store', planJob],
  ])(
    'keeps the %s of a job whose account was linked to Google before its %s step',
    async (kind, step, started) => {
      const anon = await threeDays(`cj14-${kind}-${step}`);
      const google = await pro(`cj15-${kind}-${step}`);
      const job = await started(anon.cookie);
      coach.answers = [kind === 'review' ? review : next];
      await runJobs(env, { [step]: () => mergeAccount(open(env), anon.id, google.id) });
      const report = reportOf(await statusOf(google.cookie, job));
      expect(report?.review).toEqual(review);
      expect(report?.next).toEqual(kind === 'review' ? null : { ...next, profile });
      expect(await stored(google.id)).toHaveLength(1);
    },
  );

  it('fails a plan job whose review is gone by the time it stores', async () => {
    const { cookie, id } = await threeDays('cj18');
    coach.answers = [review];
    await reviewed(cookie);
    const job = await jobOf(await plan(cookie));
    coach.answers = [next];
    await runJobs(env, {
      store: () => env.DB.prepare('delete from coach_reviews where user_id = ?').bind(id).run(),
    });
    expect(await statusOf(cookie, job)).toEqual({ status: 'failed' });
  });
});

describe('coach: the numbers, without the model', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'], now: NOW });
    coach.asked = [];
    coach.answers = [];
    workflow.instances.clear();
  });
  afterEach(() => vi.useRealTimers());

  const month = (cookie: string, today = utcToday()) => get(`/coach/month?today=${today}`, cookie);
  const workout = (id: string, day: string, sets: object[]) => {
    const change = done(id, null, [], { day });
    return {
      ...change,
      payload: { ...change.payload, workout: { ...change.payload.workout, sets } },
    };
  };
  const plank = (workoutId: string, planStep: number, heldMs: number) => ({
    ...set(workoutId, `${workoutId}-${planStep}`, planStep),
    exercise: 'plank',
    goal: { type: 'seconds', n: 30 },
    reps: 0,
    heldMs,
  });
  const squats = (workoutId: string, planStep: number, reps: number, exercise = 'squat') => ({
    ...set(workoutId, `${workoutId}-${planStep}`, planStep),
    exercise,
    reps,
  });

  it('gives anyone signed in the numbers of their last 30 days, from 3 days trained', async () => {
    const { cookie } = await threeDays('cm1', false);
    const answer = await month(cookie);
    expect(answer.status).toBe(200);
    const squatDay = (day: string) => ({ day, best: 10, reached: [true] });
    expect(await answer.json()).toEqual({
      from: '2026-10-14',
      to: '2026-11-12',
      trainedDays: 3,
      trainedDaysBefore: 0,
      trainedByWeekday: { MON: 1, TUE: 1, WED: 1, THU: 0, FRI: 0, SAT: 0, SUN: 0 },
      trainedOn: ['2026-11-09', '2026-11-10', '2026-11-11'],
      exercises: [
        {
          exercise: 'squat',
          unit: 'reps',
          sets: 3,
          total: 30,
          totalBefore: 0,
          best: 10,
          bestBefore: null,
          limitSet: null,
          missedGoals: 0,
          tests: [],
          days: [squatDay('2026-11-09'), squatDay('2026-11-10'), squatDay('2026-11-11')],
        },
      ],
    });

    const twoDays = await trained('cm2', ['2026-11-10', '2026-10-13', '2026-11-11'], false);
    const tooFew = await month(twoDays.cookie);
    expect(tooFew.status).toBe(409);
    expect(await tooFew.json()).toEqual({
      error: 'the coach needs more training days',
      trainedDays: 2,
      needed: 3,
    });
    for (const today of ['2026-11-10', '2026-11-14', 'today'])
      expect((await month(cookie, today)).status, today).toBe(400);
    expect((await get('/coach/month', cookie)).status).toBe(400);
    expect(coach.asked).toEqual([]);
  });

  it('sums every month since the first one trained, empty months included, for Pro, and keeps a best that only a smaller goal undercut', async () => {
    const { cookie } = await pro('ch1');
    expect(await (await get('/coach/history', cookie)).json()).toEqual({ months: [], reviews: [] });
    const created = create('ch1-daily', 'ch1-daily-v');
    const daily = {
      ...created,
      payload: {
        ...created.payload,
        version: {
          ...created.payload.version,
          dailyTotal: true,
          plan: [{ steps: [{ exercise: 'lunge', goal: { type: 'reps', n: 100 } }], rounds: 1 }],
        },
      },
    };
    const tries = workout('ch1-f', '2026-10-07', [
      { ...squats('ch1-f', 0, 6, 'lunge'), goal: { type: 'reps', n: 100 } },
    ]);
    await push(cookie, [
      daily,
      {
        ...tries,
        payload: {
          ...tries.payload,
          workout: { ...tries.payload.workout, versionId: 'ch1-daily-v' },
        },
      },
      workout('ch1-g', '2026-09-04', [squats('ch1-g', 0, 10, 'lunge')]),
      workout('ch1-a', '2026-09-03', [squats('ch1-a', 0, 10), plank('ch1-a', 1, 31_900)]),
      workout('ch1-b', '2026-09-03', [squats('ch1-b', 0, 12, 'pushup')]),
      workout('ch1-e', '2026-10-06', [{ ...squats('ch1-e', 0, 8), goal: { type: 'reps', n: 8 } }]),
      workout('ch1-c', '2026-11-10', [
        squats('ch1-c', 0, 15),
        plank('ch1-c', 1, 45_200),
        { ...squats('ch1-c', 2, 7, 'pushup'), goal: { type: 'reps', n: 15 } },
      ]),
      workout('ch1-d', '2026-11-11', []),
      workout('ch1-h', '2026-11-12', [squats('ch1-h', 0, 0)]),
      workout('ch1-j', '2026-11-13', [plank('ch1-j', 0, 400)]),
    ]);
    const answer = await get('/coach/history', cookie);
    expect(answer.status).toBe(200);
    expect(await answer.json()).toEqual({
      months: [
        {
          month: '2026-09',
          trainedDays: 2,
          workouts: 3,
          reps: 32,
          heldSeconds: 31,
          exercises: [
            { exercise: 'lunge', unit: 'reps', best: 10 },
            { exercise: 'plank', unit: 'seconds', best: 31 },
            { exercise: 'pushup', unit: 'reps', best: 12 },
            { exercise: 'squat', unit: 'reps', best: 10 },
          ],
        },
        {
          month: '2026-10',
          trainedDays: 2,
          workouts: 2,
          reps: 14,
          heldSeconds: 0,
          exercises: [
            { exercise: 'lunge', unit: 'reps', best: 10 },
            { exercise: 'squat', unit: 'reps', best: 10 },
          ],
        },
        {
          month: '2026-11',
          trainedDays: 2,
          workouts: 2,
          reps: 22,
          heldSeconds: 45,
          exercises: [
            { exercise: 'plank', unit: 'seconds', best: 45 },
            { exercise: 'pushup', unit: 'reps', best: 7 },
            { exercise: 'squat', unit: 'reps', best: 15 },
          ],
        },
      ],
      reviews: [],
    });

    const free = await threeDays('ch2', false);
    expect((await get('/coach/history', free.cookie)).status).toBe(402);
  });

  it('shows a month of only empty sets as not trained, with no exercises', async () => {
    const { cookie } = await pro('ch3');
    await push(cookie, [
      workout('ch3-a', '2026-09-03', [squats('ch3-a', 0, 10)]),
      workout('ch3-b', '2026-10-06', [squats('ch3-b', 0, 0, 'lunge')]),
    ]);
    const { months } = await (await get('/coach/history', cookie)).json();
    expect(months[1]).toEqual({
      month: '2026-10',
      trainedDays: 0,
      workouts: 0,
      reps: 0,
      heldSeconds: 0,
      exercises: [],
    });
  });

  it('drops an earlier best after an empty set that fell short, even in a month shown as not trained', async () => {
    const { cookie } = await pro('ch4');
    const tried = (id: string, step: number, exercise: string, reps: number, n: number) => ({
      ...squats(id, step, reps, exercise),
      goal: { type: 'reps', n },
    });
    await push(cookie, [
      workout('ch4-a', '2026-09-06', [
        tried('ch4-a', 0, 'pushup', 20, 20),
        tried('ch4-a', 1, 'squat', 20, 20),
      ]),
      workout('ch4-b', '2026-10-06', [tried('ch4-b', 0, 'pushup', 0, 15)]),
      workout('ch4-c', '2026-11-06', [
        tried('ch4-c', 0, 'pushup', 15, 15),
        tried('ch4-c', 1, 'squat', 15, 15),
        tried('ch4-c', 2, 'squat', 0, 15),
      ]),
    ]);
    const { months } = await (await get('/coach/history', cookie)).json();
    expect(months.map(({ exercises }: { exercises: object[] }) => exercises)).toEqual([
      [
        { exercise: 'pushup', unit: 'reps', best: 20 },
        { exercise: 'squat', unit: 'reps', best: 20 },
      ],
      [],
      [
        { exercise: 'pushup', unit: 'reps', best: 15 },
        { exercise: 'squat', unit: 'reps', best: 15 },
      ],
    ]);
  });

  it('shows a kept review again by its id, only to its owner', async () => {
    const { cookie, id } = await threeDays('cr1');
    coach.answers = [review, { ...review, focus: 'Longer holds' }];
    const first = reportOf(await reviewed(cookie));
    await reviewed(cookie);
    const [older, newer] = await rowIds(id);
    expect((await (await get('/coach/history', cookie)).json()).reviews).toEqual([
      { id: newer, writtenOn: '2026-11-12', trainedDays: 3, focus: 'Longer holds' },
      { id: older, writtenOn: '2026-11-12', trainedDays: 3, focus: 'More days' },
    ]);
    const shown = await get(`/coach/review/${older}`, cookie);
    expect(shown.status).toBe(200);
    expect(readReport(await shown.json())).toEqual(first);

    const other = await pro('cr2');
    for (const path of [`/coach/review/${older}`, '/coach/review/999999', '/coach/review/first'])
      expect((await get(path, other.cookie)).status, path).toBe(404);
    const free = await pro('cr3', false);
    expect((await get(`/coach/review/${older}`, free.cookie)).status).toBe(402);
  });
});
