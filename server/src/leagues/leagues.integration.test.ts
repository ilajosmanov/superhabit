import { addDays } from '@/lib/day';
import { is } from 'drizzle-orm';
import { SQLiteUpdateBase } from 'drizzle-orm/sqlite-core';
import { describe, expect, it, vi } from 'vite-plus/test';

import { open } from '../db/db';
import { push, create, join } from '../__fixtures__/outbox';
import { SUGGESTED_CHALLENGES } from '@/challenges/suggested';
import { anonymously, call, env, idOf, passedBeforeLimit, someone } from '../__fixtures__/worker';
import { board, closeWeek, weekOf } from './store';

const db = open(env);
const WEEK = '2026-11-02';
const WEDNESDAY = Date.parse('2026-11-04T10:00:00Z');
let workouts = 0;
async function squats(cookie: string, reps: number[], endedAt = WEDNESDAY, day = '2026-11-04') {
  const id = `league-workout-${++workouts}`;
  const result = await push(cookie, [
    {
      entity: 'workout',
      entityId: id,
      op: 'done',
      payload: {
        workout: {
          id,
          runId: null,
          versionId: null,
          day,
          startedAt: endedAt - 60_000,
          endedAt,
          tzOffsetMin: 0,
          tz: 'Europe/London',
          appVersion: '1.0.0',
          sets: reps.map((n, planStep) => ({
            id: `${id}-set-${planStep}`,
            workoutId: id,
            planStep,
            exercise: 'squat',
            goal: { type: 'reps', n: 10 },
            reps: n,
            noReps: 0,
            heldMs: 0,
            startedAt: endedAt - 30_000,
            endedAt,
            counterVersion: '1.1.0',
            attempts: [],
            metrics: null,
          })),
        },
      },
    },
  ]);
  expect(result).toEqual({ results: [{ ok: true }] });
}

async function places(week: string, people: { id: string }[]) {
  const { results } = await env.DB.prepare(
    'select user_id, league, points, rank, move from league_weeks where week = ? and user_id in (select value from json_each(?))',
  )
    .bind(week, JSON.stringify(people.map((p) => p.id)))
    .all<{
      user_id: string;
      league: string;
      points: number | null;
      rank: number | null;
      move: string | null;
    }>();
  return results
    .map((r) => ({ ...r, who: people.findIndex((p) => p.id === r.user_id) }))
    .sort((x, y) => Number(x.rank) - Number(y.rank) || x.who - y.who)
    .map((r) => [r.who, r.league, r.points, r.move]);
}

async function lastWeek(week: string, people: { id: string; league: string }[]) {
  await env.DB.batch(
    people.map(({ id, league }, i) =>
      env.DB.prepare(
        "insert into league_weeks (user_id, week, league, cohort, points, rank, move) values (?, ?, ?, ?, 1, 1, 'stay')",
      ).bind(id, week, league, i),
    ),
  );
  await closeWeek(db, week);
}

const show = (cookie: string, visible: unknown) =>
  call('/leaderboard/visibility', {
    method: 'PUT',
    headers: { cookie, 'content-type': 'application/json' },
    body: JSON.stringify({ visible }),
  });

describe('leagues', () => {
  it.each(['created_at', 'retired_at'])(
    'keeps a cohort readable and closable with an invalid stored %s',
    async (column) => {
      const week = column === 'created_at' ? '2031-01-06' : '2031-01-20';
      const now = Date.parse(`${week}T10:00:00Z`);
      await closeWeek(db, addDays(week, -7));
      const member = await someone();
      const peer = await someone();
      const authored = create('invalid-date', 'invalid-date-v1');
      const joined = join('invalid-date-run', 'invalid-date');
      await push(member.cookie, [
        authored,
        { ...joined, payload: { ...joined.payload, startedOn: week } },
      ]);
      await squats(member.cookie, [10], now, week);
      await squats(peer.cookie, [10], now, week);
      await board(db, member.id, now);
      const table = column === 'created_at' ? 'challenge_versions' : 'challenges';
      await env.DB.prepare(`update ${table} set ${column} = ? where user_id = ?`)
        .bind(Number.MAX_SAFE_INTEGER, member.id)
        .run();
      const result = await board(db, peer.id, now);
      expect(result?.rows.filter((row) => row.points > 0).map((row) => row.points)).toEqual([
        10, 10,
      ]);
      await closeWeek(db, week);
      expect((await places(week, [member, peer])).map((row) => row[2])).toEqual([10, 10]);
    },
  );

  it.each(['custom', 'suggested'])(
    'preserves the bonus across %s recovery, unless another run requires training',
    async (origin) => {
      await closeWeek(db, '2030-01-28');
      const person = await someone();
      const suggested = SUGGESTED_CHALLENGES.find(
        (entry) => entry.challenge.name === 'Floor circuit',
      );
      if (!suggested) throw new Error('missing floor circuit');
      const authored = create('recovery', 'recovery-v1');
      const joined = join('recovery-run', origin === 'custom' ? 'recovery' : suggested.id);
      await push(person.cookie, [
        ...(origin === 'custom'
          ? [
              {
                ...authored,
                payload: {
                  ...authored.payload,
                  version: {
                    ...authored.payload.version,
                    days: 3,
                    restartOnMiss: false,
                    plan: {
                      type: 'scheduled',
                      session: authored.payload.version.plan,
                      schedule: ['training', 'rest', 'training'],
                    },
                  },
                },
              },
            ]
          : []),
        {
          ...joined,
          payload: {
            ...joined.payload,
            startedOn: '2030-02-04',
            pinnedVersionId: origin === 'custom' ? 'recovery-v1' : suggested.versionId,
          },
        },
      ]);
      await squats(person.cookie, [10, 10], Date.parse('2030-02-04T10:00:00Z'), '2030-02-04');
      await squats(person.cookie, [10, 10], Date.parse('2030-02-06T10:00:00Z'), '2030-02-06');
      expect(
        (await board(db, person.id, Date.parse('2030-02-06T10:00:00Z')))?.rows.find(
          (row) => row.you,
        )?.points,
      ).toBe(41);
      const daily = create('daily', 'daily-v1');
      const dailyRun = join('daily-run', 'daily');
      await push(person.cookie, [
        {
          ...daily,
          payload: {
            ...daily.payload,
            version: { ...daily.payload.version, createdAt: Date.parse('2030-02-03T12:00:00Z') },
          },
        },
        { ...dailyRun, payload: { ...dailyRun.payload, startedOn: '2030-02-04' } },
      ]);
      expect(
        (await board(db, person.id, Date.parse('2030-02-06T10:00:00Z')))?.rows.find(
          (row) => row.you,
        )?.points,
      ).toBe(40);
    },
  );
  it('shows your board with live points; others are nameless until they choose to be seen', async () => {
    await closeWeek(db, '2026-10-26');
    const ann = await someone('Ann Marie Lee');
    const bob = await someone('Bob');
    await squats(ann.cookie, [10, 5]);
    await squats(bob.cookie, [10]);
    await squats(ann.cookie, [10], Date.parse('2026-11-09T00:00:00Z'), '2026-11-09');

    const before = await board(db, ann.id, WEDNESDAY);
    expect(before).toMatchObject({ week: WEEK, league: 'bronze', visible: null, last: null });
    expect((await board(db, bob.id, WEDNESDAY))?.rows).toEqual([
      {
        rank: 1,
        you: false,
        name: null,
        image: null,
        points: 15,
        league: 'bronze',
        move: 'up',
      },
      {
        rank: 2,
        you: true,
        name: 'Bob',
        image: expect.any(String),
        points: 10,
        league: 'bronze',
        move: 'stay',
      },
    ]);
    expect(before?.rows[0]).toMatchObject({ you: true, name: 'Ann L.', points: 15 });

    expect((await show(ann.cookie, true)).status).toBe(204);
    expect((await board(db, bob.id, WEDNESDAY))?.rows[0]).toMatchObject({ name: 'Ann L.' });
    await show(ann.cookie, false);
    expect((await board(db, bob.id, WEDNESDAY))?.rows[0]).toMatchObject({
      name: null,
      image: null,
    });
    expect((await show(ann.cookie, 'yes')).status).toBe(400);

    await call('/account', { method: 'DELETE', headers: { cookie: ann.cookie } });
    expect((await board(db, bob.id, WEDNESDAY))?.rows).toHaveLength(1);
  });

  it('settles last week before anyone new joins this one, and everyone on a board goes on to the next', async () => {
    await closeWeek(db, '2026-08-31');
    const week = '2026-09-07';
    const tuesday = Date.parse('2026-09-08T08:00:00Z');
    const crew = await Promise.all(Array.from({ length: 4 }, () => someone()));
    for (const [i, { cookie }] of crew.slice(0, 3).entries()) {
      await squats(cookie, [10 - i], tuesday, '2026-09-08');
    }
    await board(db, crew[3].id, tuesday);

    const nextMonday = Date.parse('2026-09-14T00:00:01Z');
    expect(await board(db, crew[0].id, nextMonday)).toBeNull();

    await closeWeek(db, week);
    expect(await places(week, crew)).toEqual([
      [0, 'bronze', 10, 'up'],
      [1, 'bronze', 9, 'stay'],
      [2, 'bronze', 8, 'stay'],
      [3, 'bronze', 0, 'stay'],
    ]);
    expect(await places('2026-09-14', crew)).toEqual([
      [0, 'silver', null, null],
      [1, 'bronze', null, null],
      [2, 'bronze', null, null],
      [3, 'bronze', null, null],
    ]);
  });

  it('moves the top up only if they scored, and the bottom of Silver down', async () => {
    const [a, b] = ['2026-08-03', '2026-08-10'];
    const crew = await Promise.all(Array.from({ length: 12 }, () => someone()));
    for (const [i, { cookie }] of crew.slice(0, 3).entries()) {
      await squats(cookie, [10 - i], Date.parse('2026-08-04T08:00:00Z'), '2026-08-04');
    }
    await closeWeek(db, '2026-07-27');
    for (const { id } of crew.slice(3)) await board(db, id, Date.parse('2026-08-04T09:00:00Z'));
    expect(await board(db, crew[3].id, Date.parse('2026-08-04T09:00:00Z'))).toMatchObject({
      zone: 3,
      up: 0,
    });
    await closeWeek(db, a);
    expect((await places(a, crew)).slice(0, 4)).toEqual([
      [0, 'bronze', 10, 'up'],
      [1, 'bronze', 9, 'up'],
      [2, 'bronze', 8, 'up'],
      [expect.any(Number), 'bronze', 0, 'stay'],
    ]);

    await squats(crew[0].cookie, [10, 10], Date.parse('2026-08-11T08:00:00Z'), '2026-08-11');
    await squats(crew[1].cookie, [10], Date.parse('2026-08-11T08:00:00Z'), '2026-08-11');
    await closeWeek(db, b);
    expect(await places(b, crew.slice(0, 3))).toEqual([
      [0, 'silver', 20, 'up'],
      [1, 'silver', 10, 'stay'],
      [2, 'silver', 0, 'down'],
    ]);
    expect(await places('2026-08-17', crew.slice(0, 3))).toEqual([
      [0, 'gold', null, null],
      [1, 'silver', null, null],
      [2, 'bronze', null, null],
    ]);
    const monday = Date.parse('2026-08-17T09:00:00Z');
    expect(await board(db, crew[0].id, monday)).toMatchObject({
      league: 'gold',
      zone: 0,
      last: { week: b, league: 'silver', rank: 1, points: 20 },
    });
    expect(await board(db, crew[2].id, monday)).toMatchObject({
      league: 'bronze',
      last: { week: b, league: 'silver', rank: 3, points: 0 },
    });
  });

  it('fills a league board up to 15, then opens a second, and never mixes leagues on one', async () => {
    const [before, week] = ['2027-05-03', '2027-05-10'];
    const people = await Promise.all(Array.from({ length: 19 }, () => someone()));
    await lastWeek(
      before,
      people.map(({ id }, i) => ({ id, league: i < 16 ? 'silver' : 'bronze' })),
    );
    const { results } = await env.DB.prepare(
      'select league, cohort, count(*) as n from league_weeks where week = ? group by league, cohort order by league, cohort',
    )
      .bind(week)
      .all();
    expect(results).toEqual([
      { league: 'bronze', cohort: 0, n: 3 },
      { league: 'silver', cohort: 0, n: 15 },
      { league: 'silver', cohort: 1, n: 1 },
    ]);
  });

  it('moves a league of one up when its leader scored, and down when they scored nothing', async () => {
    const [scorer, idle] = await Promise.all([someone(), someone()]);
    await lastWeek('2027-06-07', [{ id: scorer.id, league: 'silver' }]);
    await squats(scorer.cookie, [10], Date.parse('2027-06-16T08:00:00Z'), '2027-06-16');
    expect(await board(db, scorer.id, Date.parse('2027-06-16T09:00:00Z'))).toMatchObject({
      up: 0,
      rows: [{ you: true, move: 'up' }],
    });
    await closeWeek(db, '2027-06-14');
    expect(await places('2027-06-14', [scorer])).toEqual([[0, 'silver', 10, 'up']]);
    expect(await places('2027-06-21', [scorer])).toEqual([[0, 'gold', null, null]]);

    await lastWeek('2027-07-05', [{ id: idle.id, league: 'silver' }]);
    await closeWeek(db, '2027-07-12');
    expect(await places('2027-07-12', [idle])).toEqual([[0, 'silver', 0, 'down']]);
  });

  it('shows the top 10 of every other league and its size, named only by who chose to be seen', async () => {
    const [before, week] = ['2027-08-02', '2027-08-09'];
    const wednesday = Date.parse('2027-08-11T08:00:00Z');
    const gold = await Promise.all(Array.from({ length: 12 }, (_, i) => someone(`Gil Gold${i}`)));
    const [you, bronze] = await Promise.all([someone(), someone('Bea Brown')]);
    await lastWeek(before, [
      ...gold.map(({ id }) => ({ id, league: 'gold' })),
      { id: you.id, league: 'silver' },
      { id: bronze.id, league: 'bronze' },
    ]);
    for (const [i, { cookie }] of gold.entries()) {
      await squats(cookie, Array(12 - i).fill(10), wednesday, '2027-08-11');
    }
    await show(gold[0].cookie, true);

    const seen = await board(db, you.id, wednesday);
    expect(seen).toMatchObject({ week, league: 'silver', rows: [{ you: true, league: 'silver' }] });
    const others = Object.fromEntries((seen?.others ?? []).map((group) => [group.league, group]));
    expect(Object.keys(others).sort()).toEqual(['bronze', 'gold']);
    expect(others.bronze).toEqual({
      league: 'bronze',
      size: 1,
      rows: [
        {
          rank: 1,
          you: false,
          name: null,
          image: null,
          points: 0,
          league: 'bronze',
          move: 'stay',
        },
      ],
    });
    expect(others.gold.size).toBe(12);
    expect(
      others.gold.rows.map((row) => [row.rank, row.you, row.name, row.image, row.points, row.move]),
    ).toEqual([
      [1, false, 'Gil G.', expect.any(String), 120, 'stay'],
      [2, false, null, null, 110, 'stay'],
      [3, false, null, null, 100, 'stay'],
      [4, false, null, null, 90, 'stay'],
      [5, false, null, null, 80, 'stay'],
      [6, false, null, null, 70, 'stay'],
      [7, false, null, null, 60, 'stay'],
      [8, false, null, null, 50, 'stay'],
      [9, false, null, null, 40, 'down'],
      [10, false, null, null, 30, 'down'],
    ]);
  });

  it('leaves out another league when nobody on it still has an account', async () => {
    const you = await someone();
    await lastWeek('2027-09-06', [
      { id: you.id, league: 'silver' },
      { id: 'deleted-bronze', league: 'bronze' },
    ]);
    const seen = await board(db, you.id, Date.parse('2027-09-15T08:00:00Z'));
    expect(seen).toMatchObject({ week: '2027-09-13', league: 'silver' });
    expect(seen?.others).toEqual([]);
  });

  it('keeps someone on 0 on a board a league lower each week, until their fourth week in a row on 0', async () => {
    const [idle, deleted] = await Promise.all([someone(), someone()]);
    await env.DB.batch(
      [idle, deleted].map(({ id }) =>
        env.DB.prepare(
          "insert into league_weeks (user_id, week, league, cohort, points, rank, move) values (?, '2028-03-06', 'gold', 0, 0, 1, 'down')",
        ).bind(id),
      ),
    );
    await env.DB.prepare('delete from user where id = ?').bind(deleted.id).run();
    for (const week of ['2028-03-06', '2028-03-13', '2028-03-20']) await closeWeek(db, week);
    expect(await places('2028-03-13', [idle, deleted])).toEqual([[0, 'silver', 0, 'down']]);
    expect(await places('2028-03-20', [idle, deleted])).toEqual([[0, 'bronze', 0, 'stay']]);
    expect(await board(db, idle.id, Date.parse('2028-03-28T09:00:00Z'))).toMatchObject({
      league: 'bronze',
      rows: [{ you: true, points: 0 }],
    });
    await closeWeek(db, '2028-03-27');
    expect(await places('2028-04-03', [idle])).toEqual([]);
  });

  it('puts whoever trained on a board when the week closes, and nobody after it has', async () => {
    const quiet = await someone();
    const late = await someone();
    const week = '2026-07-06';
    await squats(quiet.cookie, [10], Date.parse('2026-07-12T23:59:59Z'), '2026-07-12');
    await closeWeek(db, week);
    await squats(late.cookie, [10], Date.parse('2026-07-12T22:00:00Z'), '2026-07-12');
    await closeWeek(db, week);
    expect(await places(week, [quiet, late])).toEqual([[0, 'bronze', 10, 'up']]);
    expect(await places('2026-07-13', [quiet, late])).toEqual([[0, 'silver', null, null]]);

    const empty = '2026-05-04';
    await closeWeek(db, empty);
    await squats(late.cookie, [10], Date.parse('2026-05-06T08:00:00Z'), '2026-05-06');
    await closeWeek(db, empty);
    expect(await places(empty, [late])).toEqual([]);
  });

  it('never puts someone who shared without signing in on a board', async () => {
    const week = '2026-03-02';
    const peer = await someone();
    const cookie = await anonymously();
    const anon = { cookie, id: await idOf(cookie) };
    await squats(peer.cookie, [10], Date.parse('2026-03-04T10:00:00Z'), '2026-03-04');
    await squats(anon.cookie, [10, 10], Date.parse('2026-03-04T10:00:00Z'), '2026-03-04');
    await closeWeek(db, week);
    expect(await places(week, [peer, anon])).toEqual([[0, 'bronze', 10, 'up']]);
    expect((await call('/leaderboard', { headers: { cookie } })).status).toBe(403);
    expect((await show(cookie, true)).status).toBe(403);
    const boards = await env.DB.prepare('select count(*) as n from league_weeks where user_id = ?')
      .bind(anon.id)
      .first();
    expect(boards).toEqual({ n: 0 });
  });

  it("scores a row it can't read as 0: the board still answers and the week still closes", async () => {
    const week = '2026-04-06';
    const crew = await Promise.all([someone(), someone()]);
    for (const { cookie } of crew) {
      await squats(cookie, [10], Date.parse('2026-04-07T08:00:00Z'), '2026-04-07');
    }
    await env.DB.prepare("update workouts set day = '2026-99-99' where user_id = ?")
      .bind(crew[0].id)
      .run();
    await closeWeek(db, '2026-03-30');
    const wednesday = Date.parse('2026-04-08T08:00:00Z');
    await board(db, crew[0].id, wednesday);
    expect((await board(db, crew[1].id, wednesday))?.rows.map((r) => r.points)).toEqual([10, 0]);
    await closeWeek(db, week);
    expect(await places(week, crew)).toEqual([
      [1, 'bronze', 10, 'up'],
      [0, 'bronze', 0, 'stay'],
    ]);
  });

  it('finishes a close that failed on one board, without letting anyone new in', async () => {
    const week = '2026-06-01';
    const crew = await Promise.all(Array.from({ length: 4 }, () => someone()));
    for (const { cookie } of crew.slice(0, 3)) {
      await squats(cookie, [10], Date.parse('2026-06-02T08:00:00Z'), '2026-06-02');
    }
    for (const [i, { id }] of crew.slice(0, 3).entries()) {
      await env.DB.prepare(
        "insert into league_weeks (user_id, week, league, cohort) values (?, ?, 'bronze', ?)",
      )
        .bind(id, week, i < 2 ? 0 : 1)
        .run();
    }
    const batch = db.batch.bind(db);
    let failed = false;
    const spy = vi.spyOn(db, 'batch').mockImplementation((statements) => {
      if (!failed && is(statements[0], SQLiteUpdateBase)) {
        failed = true;
        return Promise.reject(new Error('D1 is down'));
      }
      return batch(statements);
    });
    await expect(closeWeek(db, week)).rejects.toThrow(AggregateError);
    spy.mockRestore();
    expect((await places(week, crew)).filter(([, , , move]) => move === null)).toHaveLength(2);
    expect(await places('2026-06-08', crew)).toHaveLength(1);
    expect(await board(db, crew[3].id, Date.parse('2026-06-09T08:00:00Z'))).toBeNull();

    await squats(crew[3].cookie, [10], Date.parse('2026-06-03T08:00:00Z'), '2026-06-03');
    await closeWeek(db, week);
    expect((await places(week, crew)).map(([who, , points]) => [who, points])).toEqual(
      expect.arrayContaining([
        [0, 10],
        [1, 10],
        [2, 10],
      ]),
    );
    expect(await places(week, crew)).toHaveLength(3);
    expect(await places('2026-06-08', crew)).toHaveLength(3);
    expect(await board(db, crew[3].id, Date.parse('2026-06-09T08:00:00Z'))).toMatchObject({
      league: 'bronze',
    });
  });

  it('names a week by its Monday, which starts at midnight UTC', () => {
    expect(weekOf(WEDNESDAY)).toBe(WEEK);
    expect(weekOf(Date.parse('2026-11-08T23:59:59Z'))).toBe(WEEK);
    expect(weekOf(Date.parse('2026-11-09T00:00:00Z'))).toBe('2026-11-09');
  });

  it('answers 60 board reads a minute from one account', async () => {
    const { cookie } = await someone();
    const read = async () => (await call('/leaderboard', { headers: { cookie } })).status;
    const passed = await passedBeforeLimit(read, 60);
    expect(passed).toBeGreaterThanOrEqual(60);
    expect(passed).toBeLessThanOrEqual(120);
  }, 20_000);

  it('takes 60 visibility choices a minute from one account, each under 4 KB', async () => {
    const { cookie } = await someone();
    const padded = await call('/leaderboard/visibility', {
      method: 'PUT',
      headers: { cookie, 'content-type': 'application/json' },
      body: JSON.stringify({ visible: true, note: 'x'.repeat(4096) }),
    });
    expect(padded.status).toBe(413);
    const passed = await passedBeforeLimit(async () => (await show(cookie, true)).status, 60);
    expect(passed).toBeGreaterThanOrEqual(59);
    expect(passed).toBeLessThanOrEqual(120);
  }, 20_000);
});
