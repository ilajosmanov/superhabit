import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test';

import { create, done, join, leave, push } from '../__fixtures__/outbox';
import { call, coach, env, revenuecat, someone } from '../__fixtures__/worker';
import { readReport } from '@/coach/report';

const YEAR = 365 * 86_400_000;
const NOW = Date.parse('2026-11-12T12:00:00Z');

const profile = { goal: 'habit', daysAWeek: 3, minutes: 20, avoid: ['burpee'] };
const review = {
  summary: 'You trained 3 days in a row.',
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
  days: 7,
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
        steps: [{ exercise: 'burpee', amount: 10, growTo: null, test: false }],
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
const latest = (cookie: string) => call('/coach/review', { headers: { cookie } });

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

  it('asks once more when the answer does not hold up against the data, then shows nothing', async () => {
    const { cookie, id } = await threeDays('cw3');
    coach.answers = [aboutLunges, review];
    expect((await ask(cookie)).status).toBe(200);
    expect(coach.asked).toHaveLength(2);
    expect(JSON.parse(coach.asked[1]).input[2].content[0].text).toContain(
      'lunge is not in the data',
    );

    coach.answers = [aboutLunges, aboutLunges];
    expect((await ask(cookie)).status).toBe(204);
    expect(coach.asked).toHaveLength(4);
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

  it('asks once more when the challenges break a rule, then keeps the review without them', async () => {
    const { cookie, id } = await threeDays('cn3');
    coach.answers = [review, burpees, next];
    await ask(cookie);
    expect((await plan(cookie)).status).toBe(200);
    expect(JSON.parse(coach.asked[2]).input[2].content[0].text).toContain(
      'burpee is one they avoid',
    );

    coach.answers = [burpees, burpees];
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
        suggestions: [{ name: 'Squats, three days', days: 7, plan: squats.plan }],
        profile,
      },
    });
  });

  it('shows nothing when the kept report no longer fits what the phone reads, and still builds on it', async () => {
    const { cookie, id } = await threeDays('cn8');
    coach.answers = [review, next];
    await ask(cookie);
    await plan(cookie);
    await env.DB.prepare(
      `update coach_reviews set review = json_remove(review, '$.summary') where user_id = ?`,
    )
      .bind(id)
      .run();
    expect((await latest(cookie)).status).toBe(204);
    expect((await plan(cookie)).status).toBe(409);

    coach.answers = [review];
    await ask(cookie);
    expect(requestIn(coach.asked[2]).before).toEqual({
      writtenOn: '2026-11-12',
      focus: 'More days',
      remember: 'Squats feel fine. Three days a week suits you.',
      next: { suggestions: [{ name: 'Squats, three days', days: 7, plan: squats.plan }], profile },
    });
  });
});
