import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test';

import { create, done, join, leave, push, set } from '../__fixtures__/outbox';
import { call, coach, env, revenuecat, someone } from '../__fixtures__/worker';
import { readReport } from '@/coach/report';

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
const ask = (cookie: string, body: unknown = { today: utcToday() }) =>
  post('/coach/review', cookie, body);
const plan = (cookie: string, body: unknown = { profile }) => post('/coach/next', cookie, body);
const get = (path: string, cookie: string) => call(path, { headers: { cookie } });
const latest = (cookie: string) => get('/coach/review', cookie);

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
  env.DB.prepare(
    'select written_on, next, next_asked from coach_reviews where user_id = ? order by id',
  )
    .bind(id)
    .all()
    .then(({ results }) => results);

describe('coach: the look back at the last 30 days', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'], now: NOW });
    coach.asked = [];
    coach.answers = [];
  });
  afterEach(() => vi.useRealTimers());

  it('writes a report the phone can read without asking anything, keeps it, and shows it again', async () => {
    const { cookie, id } = await threeDays('cw1');
    expect((await latest(cookie)).status).toBe(204);
    coach.answers = [review];

    const answer = await ask(cookie);
    expect(answer.status).toBe(200);
    const report = readReport(await answer.json());
    expect(report).toEqual({
      writtenOn: '2026-11-12',
      month: expect.objectContaining({ from: '2026-10-14', to: '2026-11-12', trainedDays: 3 }),
      review,
      next: null,
    });
    expect(Object.keys(requestIn(coach.asked[0]))).toEqual(['month', 'before']);

    expect(await stored(id)).toEqual([{ written_on: '2026-11-12', next: null, next_asked: 0 }]);
    const shown = await latest(cookie);
    expect(shown.status).toBe(200);
    expect(readReport(await shown.json())).toEqual(report);
  });

  it('asks again when the answer does not hold up against the data, and after three shows nothing', async () => {
    const { cookie, id } = await threeDays('cw3');
    coach.answers = [aboutLunges, review];
    expect((await ask(cookie)).status).toBe(200);
    expect(coach.asked).toHaveLength(2);
    expect(JSON.parse(coach.asked[1]).input[2].content[0].text).toContain(
      'lunge is not in the data',
    );

    coach.answers = [aboutLunges, aboutLunges, aboutLunges];
    expect((await ask(cookie)).status).toBe(204);
    expect(coach.asked).toHaveLength(5);
    expect(await stored(id)).toHaveLength(1);
  });

  it('asks nothing for an account without Pro, a day that does not fit, or too few days', async () => {
    const free = await threeDays('cw4', false);
    coach.answers = [review];
    expect((await ask(free.cookie)).status).toBe(402);
    expect((await latest(free.cookie)).status).toBe(402);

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
    for (let i = 0; i < 5; i += 1) expect((await ask(cookie)).status).toBe(200);
    const sixth = await ask(cookie);
    expect(sixth.status).toBe(429);
    expect(await sixth.json()).toEqual({
      error: 'this account has had all its reviews for today',
      limit: 'daily',
    });
    expect(coach.asked).toHaveLength(5);

    vi.setSystemTime(Date.parse('2026-11-13T00:00:01Z'));
    expect((await ask(cookie, { today: '2026-11-12' })).status).toBe(200);
  });

  it("counts the phone's own day, which may be ahead of UTC", async () => {
    vi.setSystemTime(Date.parse('2026-11-12T19:00:00Z'));
    const { cookie } = await trained('cw9', ['2026-11-11', '2026-11-12', '2026-11-13']);
    coach.answers = [review];
    const answer = await ask(cookie, { today: '2026-11-13' });
    expect(answer.status).toBe(200);
    expect(await answer.json()).toMatchObject({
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
    expect((await ask(cookie)).status).toBe(200);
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
  });
  afterEach(() => vi.useRealTimers());

  it('writes challenges for the review the person sees, from the month as of that review, and keeps them on it', async () => {
    const { cookie, id } = await threeDays('cn1');
    coach.answers = [review];
    const looked = readReport(await (await ask(cookie)).json());

    vi.setSystemTime(NOW + 86_400_000);
    await push(cookie, [done('cn1-late', null, ['cn1-late-set'], { day: '2026-11-07' })]);
    coach.answers = [next];
    const answer = await plan(cookie);
    expect(answer.status).toBe(200);
    const report = readReport(await answer.json());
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
      {
        written_on: '2026-11-12',
        next: JSON.stringify({ ...next, profile }),
        next_asked: 1,
      },
    ]);
    expect(readReport(await (await latest(cookie)).json())).toEqual(report);
  });

  it('replaces the challenges when asked again with other answers, and counts every ask', async () => {
    const { cookie, id } = await threeDays('cn2');
    coach.answers = [review, next];
    await ask(cookie);
    await plan(cookie);

    const fewer = { ...profile, daysAWeek: 4, avoid: [] };
    coach.answers = [burpees];
    const again = await plan(cookie, { profile: fewer });
    expect(again.status).toBe(200);
    expect((await again.json()).next).toEqual({ ...burpees, profile: fewer });
    expect(await stored(id)).toEqual([
      {
        written_on: '2026-11-12',
        next: JSON.stringify({ ...burpees, profile: fewer }),
        next_asked: 2,
      },
    ]);
  });

  it('asks again when the challenges break a rule, and after three keeps the review without them', async () => {
    const { cookie, id } = await threeDays('cn3');
    coach.answers = [review, burpees, next];
    await ask(cookie);
    expect((await plan(cookie)).status).toBe(200);
    expect(JSON.parse(coach.asked[2]).input[2].content[0].text).toContain(
      'burpee is one they avoid',
    );

    coach.answers = [burpees, burpees, burpees];
    expect((await plan(cookie)).status).toBe(204);
    expect(await stored(id)).toEqual([
      { written_on: '2026-11-12', next: JSON.stringify({ ...next, profile }), next_asked: 2 },
    ]);
  });

  it('asks nothing for an account without Pro, answers that do not fit, or no review', async () => {
    const free = await threeDays('cn4', false);
    expect((await plan(free.cookie)).status).toBe(402);

    const member = await threeDays('cn5');
    const none = await plan(member.cookie);
    expect(none.status).toBe(409);
    expect(await none.json()).toEqual({ error: 'the coach has no review to follow yet' });

    coach.answers = [review];
    await ask(member.cookie);
    for (const body of [
      {},
      { profile: { ...profile, daysAWeek: 1 } },
      { profile: { ...profile, minutes: 25 } },
      { profile: { ...profile, avoid: ['burpee', 'burpee'] } },
      { profile: { ...profile, avoid: ['side-squat'] } },
    ])
      expect((await plan(member.cookie, body)).status, JSON.stringify(body)).toBe(400);
    expect(coach.asked).toHaveLength(1);
  });

  it('writes challenges 5 times a review, and again for a new review', async () => {
    const { cookie } = await threeDays('cn6');
    coach.answers = [review, ...Array.from({ length: 5 }, () => next)];
    await ask(cookie);
    for (let i = 0; i < 5; i += 1) expect((await plan(cookie)).status).toBe(200);
    const sixth = await plan(cookie);
    expect(sixth.status).toBe(429);
    expect(await sixth.json()).toEqual({
      error: 'this review has had all its challenges',
      limit: 'daily',
    });
    expect(coach.asked).toHaveLength(6);

    coach.answers = [review, next];
    await ask(cookie);
    expect((await plan(cookie)).status).toBe(200);
  });

  it('gives the next review what the coach kept from the last one, challenges and answers included', async () => {
    const { cookie } = await threeDays('cn7');
    coach.answers = [review];
    await ask(cookie);

    vi.setSystemTime(NOW + 86_400_000);
    coach.answers = [{ ...review, focus: 'Longer holds' }];
    await ask(cookie);
    expect(requestIn(coach.asked[1]).before).toEqual({
      writtenOn: '2026-11-12',
      focus: 'More days',
      remember: 'Squats feel fine. Three days a week suits you.',
      next: null,
    });

    coach.answers = [next];
    await plan(cookie);
    expect(requestIn(coach.asked[2]).before.focus).toBe('More days');

    vi.setSystemTime(NOW + 2 * 86_400_000);
    coach.answers = [review];
    await ask(cookie);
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
    await ask(cookie);
    await plan(cookie);
    const long =
      'Squats every training day, a few more each week, so the month ends stronger than it began, and the last week feels easy.';
    await env.DB.prepare(
      `update coach_reviews set review = json_set(review, '$.summary', ?), next = json_set(next, '$.suggestions[0].why', ?) where user_id = ?`,
    )
      .bind(long, long, id)
      .run();
    const [kept] = await rowIds(id);
    const shown = await latest(cookie);
    expect(shown.status).toBe(200);
    expect(await shown.json()).toMatchObject({
      review: { summary: long },
      next: { suggestions: [{ why: long }] },
    });
    expect((await get(`/coach/review/${kept}`, cookie)).status).toBe(200);
    expect((await (await get('/coach/history', cookie)).json()).reviews).toHaveLength(1);

    coach.answers = [next];
    expect((await plan(cookie)).status).toBe(200);
  });

  it('shows nothing when the kept report no longer fits what the phone reads, and still builds on it', async () => {
    const { cookie, id } = await threeDays('cn8');
    coach.answers = [review, next];
    await ask(cookie);
    await plan(cookie);
    await env.DB.prepare(
      `update coach_reviews set review = json_remove(review, '$.shape'), month = json_remove(month, '$.trainedOn') where user_id = ?`,
    )
      .bind(id)
      .run();
    const [old] = await rowIds(id);
    expect((await latest(cookie)).status).toBe(204);
    expect((await plan(cookie)).status).toBe(409);
    expect((await get(`/coach/review/${old}`, cookie)).status).toBe(404);
    expect((await (await get('/coach/history', cookie)).json()).reviews).toEqual([]);

    coach.answers = [review];
    await ask(cookie);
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

describe('coach: the numbers, without the model', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'], now: NOW });
    coach.asked = [];
    coach.answers = [];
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
          trainedDays: 1,
          workouts: 1,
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

  it('shows a kept review again by its id, only to its owner', async () => {
    const { cookie, id } = await threeDays('cr1');
    coach.answers = [review, { ...review, focus: 'Longer holds' }];
    const first = readReport(await (await ask(cookie)).json());
    await ask(cookie);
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
