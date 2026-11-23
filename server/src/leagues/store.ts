import {
  and,
  count,
  desc,
  eq,
  gte,
  inArray,
  isNotNull,
  isNull,
  lt,
  lte,
  max,
  min,
  ne,
  notInArray,
} from 'drizzle-orm';

import { readSets } from '@/workout/plan/logged-set';
import { restDays } from '@/challenges/rest-days';
import { SUGGESTED_CHALLENGES, SUGGESTED_HISTORY } from '@/challenges/suggested';
import { storedPlan } from '@/workout/plan/plan';
import { aliveDays } from '@/streak/streak';

import type { Db } from '../db/db';
import {
  challenges,
  challengeVersions,
  runs,
  leaderboardChoices,
  leagueCloses,
  leagueWeeks,
  sets,
  streakEvents,
  user,
  workouts,
} from '../db/schema';
import { addDays, RATES, STREAK_BONUS, STREAK_CAP, weekPoints } from './points';

export type League = (typeof leagueWeeks.$inferSelect)['league'];
type Move = NonNullable<(typeof leagueWeeks.$inferSelect)['move']>;
const LEAGUES: League[] = ['bronze', 'silver', 'gold'];
const COHORT = 15;
const MOVE = 5;
const IDLE_WEEKS = 4;
const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

export function weekOf(now: number) {
  const date = new Date(now);
  return addDays(date.toISOString().slice(0, 10), -((date.getUTCDay() + 6) % 7));
}
const startOf = (week: string) => Date.parse(`${week}T00:00:00Z`);

const zoneOf = (n: number) => Math.min(MOVE, Math.floor(n / 3));

function moveOf(i: number, n: number, points: number, league: League): Move {
  const k = zoneOf(n);
  if ((i < k || i === 0) && points > 0 && league !== 'gold') return 'up';
  if ((i >= n - k || points === 0) && league !== 'bronze') return 'down';
  return 'stay';
}

const shifted = (league: League, move: Move | null) =>
  LEAGUES[
    Math.min(
      Math.max(LEAGUES.indexOf(league) + (move === 'up' ? 1 : move === 'down' ? -1 : 0), 0),
      2,
    )
  ];

type Board = { week: string; league: League; cohort: number };

async function pointsOf(db: Db, { week, league, cohort }: Board, members: string[]) {
  const onBoard = db
    .select({ userId: leagueWeeks.userId })
    .from(leagueWeeks)
    .where(
      and(
        eq(leagueWeeks.week, week),
        eq(leagueWeeks.league, league),
        eq(leagueWeeks.cohort, cohort),
      ),
    );
  const from = startOf(week);
  const [scored, recorded, historySets, frozen, custom, versions, participations] = await db.batch([
    db
      .select({
        userId: sets.userId,
        day: workouts.day,
        exercise: sets.exercise,
        goal: sets.goal,
        reps: sets.reps,
        heldMs: sets.heldMs,
      })
      .from(sets)
      .innerJoin(workouts, and(eq(workouts.userId, sets.userId), eq(workouts.id, sets.workoutId)))
      .where(
        and(
          inArray(sets.userId, onBoard),
          gte(sets.endedAt, from),
          lt(sets.endedAt, from + WEEK_MS),
        ),
      ),
    // shortcut: every member's whole history on each board read (~15 people, up to three boards); bound it by the
    // runs that overlap the week once histories reach years, which needs the rest-day lookback spelled out first.
    db
      .select({
        userId: workouts.userId,
        id: workouts.id,
        runId: workouts.runId,
        versionId: workouts.versionId,
        day: workouts.day,
        startedAt: workouts.startedAt,
        tz: workouts.tz,
      })
      .from(workouts)
      .where(inArray(workouts.userId, onBoard)),
    db
      .select({
        userId: sets.userId,
        id: sets.id,
        workoutId: sets.workoutId,
        planStep: sets.planStep,
        exercise: sets.exercise,
        goal: sets.goal,
        reps: sets.reps,
        heldMs: sets.heldMs,
        startedAt: sets.startedAt,
        endedAt: sets.endedAt,
      })
      .from(sets)
      .where(inArray(sets.userId, onBoard)),
    db
      .select({ userId: streakEvents.userId, day: streakEvents.day })
      .from(streakEvents)
      .where(and(inArray(streakEvents.userId, onBoard), eq(streakEvents.kind, 'used'))),
    db.select().from(challenges).where(inArray(challenges.userId, onBoard)),
    db.select().from(challengeVersions).where(inArray(challengeVersions.userId, onBoard)),
    db.select().from(runs).where(inArray(runs.userId, onBoard)),
  ]);
  const of = <T extends { userId: string }>(rows: T[]) => {
    const grouped = Map.groupBy(rows, (row) => row.userId);
    return (id: string) => grouped.get(id) ?? [];
  };
  const [scoredOf, recordedOf, setsOf, frozenOf, customOf, versionsOf, runsOf] = [
    of(scored),
    of(recorded),
    of(historySets),
    of(frozen),
    of(custom),
    of(versions),
    of(participations),
  ] as const;
  return new Map(
    members.map((id) => {
      const scoredSets = scoredOf(id);
      if (scoredSets.length === 0) return [id, 0] as const;
      const workouts = recordedOf(id).map((row) => ({ ...row, status: 'done' as const }));
      const sets = readSets(setsOf(id));
      let rest = new Set<string>();
      try {
        rest = new Set(
          restDays(
            {
              challenges: [
                ...SUGGESTED_CHALLENGES.map((entry) => ({
                  id: entry.id,
                  currentVersionId: entry.versionId,
                  retiredAt: null,
                })),
                ...customOf(id),
              ],
              versions: [
                ...[...SUGGESTED_HISTORY, ...SUGGESTED_CHALLENGES].map((entry, number) => ({
                  id: entry.versionId,
                  challengeId: entry.id,
                  number,
                  createdAt: 0,
                  ...entry.challenge,
                  plan: storedPlan(entry.challenge),
                })),
                ...versionsOf(id),
              ],
              runs: runsOf(id),
              workouts,
              sets,
            },
            addDays(week, 7),
          ),
        );
      } catch (error) {
        console.error('rest days failed for a board member', error);
      }
      const kept = new Set([
        ...aliveDays(workouts, sets),
        ...frozenOf(id).flatMap(({ day }) => (rest.has(day) ? [] : [day])),
      ]);
      return [id, weekPoints(scoredSets, kept, rest)] as const;
    }),
  );
}

function startingLeagues(
  people: string[],
  history: Pick<typeof leagueWeeks.$inferSelect, 'userId' | 'week' | 'league' | 'move'>[],
  week: string,
) {
  return people.map((userId) => {
    const last = history
      .filter((row) => row.userId === userId && row.week < week)
      .sort((a, b) => b.week.localeCompare(a.week))[0];
    return { userId, league: last ? shifted(last.league, last.move) : 'bronze' };
  });
}

const closed = (db: Db, week: string) =>
  db.select().from(leagueCloses).where(eq(leagueCloses.week, week));

// shortcut: counts and inserts aren't one transaction, so people placed at the same moment can push a board
// past 15. Harmless at our size; place with one INSERT … SELECT if boards fill up.
async function place(db: Db, week: string, people: { userId: string; league: League }[]) {
  if (people.length === 0) return;
  const boards = await db
    .select({ league: leagueWeeks.league, cohort: leagueWeeks.cohort, n: count() })
    .from(leagueWeeks)
    .where(eq(leagueWeeks.week, week))
    .groupBy(leagueWeeks.league, leagueWeeks.cohort);
  const rows = people
    .map((person) => ({ person, order: Math.random() }))
    .sort((a, b) => a.order - b.order)
    .map(({ person: { userId, league } }) => {
      const ours = boards.filter((b) => b.league === league);
      let board = ours.filter((b) => b.n < COHORT).sort((a, b) => a.n - b.n)[0];
      if (!board) {
        board = { league, cohort: Math.max(-1, ...ours.map((b) => b.cohort)) + 1, n: 0 };
        boards.push(board);
      }
      board.n++;
      return { userId, week, league, cohort: board.cohort };
    });
  for (let i = 0; i < rows.length; i += 25)
    await db
      .insert(leagueWeeks)
      .values(rows.slice(i, i + 25))
      .onConflictDoNothing();
}

export async function placeTrainers(db: Db, week: string) {
  const from = startOf(week);
  const trainers = db
    .selectDistinct({ userId: sets.userId })
    .from(sets)
    .innerJoin(user, eq(user.id, sets.userId))
    .where(
      and(
        eq(user.isAnonymous, false),
        gte(sets.endedAt, from),
        lt(sets.endedAt, from + WEEK_MS),
        notInArray(
          sets.userId,
          db
            .select({ userId: leagueWeeks.userId })
            .from(leagueWeeks)
            .where(eq(leagueWeeks.week, week)),
        ),
      ),
    );
  // shortcut: reads every earlier week of each trainer to find their latest; fine while weeks are few, read
  // only the latest row per person once there are many.
  const [people, history] = await db.batch([
    trainers,
    db
      .select()
      .from(leagueWeeks)
      .where(and(lt(leagueWeeks.week, week), inArray(leagueWeeks.userId, trainers))),
  ]);
  await place(
    db,
    week,
    startingLeagues(
      people.map((p) => p.userId),
      history,
      week,
    ),
  );
}

export async function closeWeek(db: Db, week: string) {
  const [[done], [started]] = await db.batch([
    closed(db, week),
    db
      .select({ userId: leagueWeeks.userId })
      .from(leagueWeeks)
      .where(and(eq(leagueWeeks.week, week), isNotNull(leagueWeeks.move)))
      .limit(1),
  ]);
  if (done) return;
  if (!started) await placeTrainers(db, week);
  const open = await db
    .select({ userId: leagueWeeks.userId, league: leagueWeeks.league, cohort: leagueWeeks.cohort })
    .from(leagueWeeks)
    .innerJoin(user, eq(user.id, leagueWeeks.userId))
    .where(and(eq(leagueWeeks.week, week), isNull(leagueWeeks.move)));
  const failures: unknown[] = [];
  for (const members of Map.groupBy(open, (row) => `${row.league}:${row.cohort}`).values()) {
    const { league, cohort } = members[0];
    const ids = members.map((m) => m.userId);
    try {
      const points = await pointsOf(db, { week, league, cohort }, ids);
      const ranked = ids
        .map((userId) => ({ userId, points: points.get(userId) ?? 0 }))
        .sort((a, b) => b.points - a.points || a.userId.localeCompare(b.userId));
      const [first, ...rest] = ranked.map(({ userId, points }, i) =>
        db
          .update(leagueWeeks)
          .set({ points, rank: i + 1, move: moveOf(i, ranked.length, points, league) })
          .where(and(eq(leagueWeeks.userId, userId), eq(leagueWeeks.week, week))),
      );
      await db.batch([first, ...rest]);
    } catch (error) {
      failures.push(error);
    }
  }
  const idle = db
    .select({ userId: leagueWeeks.userId })
    .from(leagueWeeks)
    .where(
      and(gte(leagueWeeks.week, addDays(week, -7 * (IDLE_WEEKS - 1))), lte(leagueWeeks.week, week)),
    )
    .groupBy(leagueWeeks.userId)
    .having(and(eq(count(), IDLE_WEEKS), eq(max(leagueWeeks.points), 0)));
  const staying = await db
    .select({
      userId: leagueWeeks.userId,
      week: leagueWeeks.week,
      league: leagueWeeks.league,
      move: leagueWeeks.move,
    })
    .from(leagueWeeks)
    .innerJoin(user, eq(user.id, leagueWeeks.userId))
    .where(
      and(
        eq(leagueWeeks.week, week),
        isNotNull(leagueWeeks.move),
        notInArray(leagueWeeks.userId, idle),
      ),
    );
  const next = addDays(week, 7);
  await place(
    db,
    next,
    startingLeagues(
      staying.map((row) => row.userId),
      staying,
      next,
    ),
  );
  if (failures.length > 0) throw new AggregateError(failures, `closing ${week}`);
  await db.insert(leagueCloses).values({ week, closedAt: Date.now() }).onConflictDoNothing();
}

function shortName(name: string) {
  const words = name.trim().split(/\s+/);
  return words.length > 1 ? `${words[0]} ${words.at(-1)?.[0]}.` : words[0];
}

const membersOf = (db: Db, { week, league, cohort }: Board) =>
  db
    .select({
      userId: leagueWeeks.userId,
      name: user.name,
      image: user.image,
      visible: leaderboardChoices.visible,
    })
    .from(leagueWeeks)
    .innerJoin(user, eq(user.id, leagueWeeks.userId))
    .leftJoin(leaderboardChoices, eq(leaderboardChoices.userId, leagueWeeks.userId))
    .where(
      and(
        eq(leagueWeeks.week, week),
        eq(leagueWeeks.league, league),
        eq(leagueWeeks.cohort, cohort),
      ),
    );

async function rowsOf(
  db: Db,
  group: Board,
  members: Awaited<ReturnType<typeof membersOf>>,
  userId: string,
) {
  const points = await pointsOf(
    db,
    group,
    members.map((m) => m.userId),
  );
  return members
    .map((m) => ({ ...m, points: points.get(m.userId) ?? 0 }))
    .sort((a, b) => b.points - a.points || a.userId.localeCompare(b.userId))
    .map((m, i, ranked) => {
      const you = m.userId === userId;
      const seen = you || m.visible === true;
      return {
        rank: i + 1,
        you,
        name: seen ? shortName(m.name) : null,
        image: seen ? m.image : null,
        points: m.points,
        league: group.league,
        move: moveOf(i, ranked.length, m.points, group.league),
      };
    });
}

export async function board(db: Db, userId: string, now: number) {
  const week = weekOf(now);
  const yours = () =>
    db
      .select()
      .from(leagueWeeks)
      .where(and(eq(leagueWeeks.userId, userId), eq(leagueWeeks.week, week)));
  let [mine] = await yours();
  if (!mine) {
    const [lastClosed] = await closed(db, addDays(week, -7));
    if (!lastClosed) return null;
    const history = await db
      .select()
      .from(leagueWeeks)
      .where(and(eq(leagueWeeks.userId, userId), lt(leagueWeeks.week, week)))
      .orderBy(desc(leagueWeeks.week))
      .limit(1);
    await place(db, week, startingLeagues([userId], history, week));
    [mine] = await yours();
  }
  const lastWeek = addDays(week, -7);
  const [members, [choice], [last], firsts] = await db.batch([
    membersOf(db, mine),
    visibility(db, userId),
    db
      .select()
      .from(leagueWeeks)
      .where(and(eq(leagueWeeks.userId, userId), eq(leagueWeeks.week, lastWeek))),
    // shortcut: other leagues show their first group; show the one holding that league's top scorer once a
    // league has more than one group.
    db
      .select({ league: leagueWeeks.league, cohort: min(leagueWeeks.cohort) })
      .from(leagueWeeks)
      .where(and(eq(leagueWeeks.week, week), ne(leagueWeeks.league, mine.league)))
      .groupBy(leagueWeeks.league),
  ]);
  const [rows, groups] = await Promise.all([
    rowsOf(db, mine, members, userId),
    Promise.all(
      firsts.map(async ({ league, cohort }) => {
        const group = { week, league, cohort: cohort ?? 0 };
        const all = await rowsOf(db, group, await membersOf(db, group), userId);
        return { league, size: all.length, rows: all.slice(0, 10) };
      }),
    ),
  ]);
  return {
    week,
    endsAt: startOf(week) + WEEK_MS,
    league: mine.league,
    // shortcut: up/down only for app builds that predate per-row moves; they read the row after the last
    // mover, so up stays below the group size. Drop both once those builds are gone.
    up: Math.min(rows.length - 1, rows.filter((row) => row.move === 'up').length),
    down: rows.filter((row) => row.move === 'down').length,
    zone: zoneOf(rows.length),
    visible: choice?.visible ?? null,
    rows,
    others: groups.filter((group) => group.size > 0),
    last:
      last && last.rank !== null
        ? { week: last.week, league: last.league, rank: last.rank, points: last.points ?? 0 }
        : null,
    rates: RATES,
    bonus: { perDay: STREAK_BONUS, days: STREAK_CAP },
  };
}

const visibility = (db: Db, userId: string) =>
  db
    .select({ visible: leaderboardChoices.visible })
    .from(leaderboardChoices)
    .where(eq(leaderboardChoices.userId, userId));

export const chooseVisibility = (db: Db, userId: string, visible: boolean) =>
  db
    .insert(leaderboardChoices)
    .values({ userId, visible, chosenAt: Date.now() })
    .onConflictDoUpdate({
      target: leaderboardChoices.userId,
      set: { visible, chosenAt: Date.now() },
    });
