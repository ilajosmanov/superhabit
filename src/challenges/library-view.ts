import { countsToLimit } from './builder';
import { toEntry, type CatalogEntry } from './catalog';
import { ONE_GO, oneGo } from './one-go';
import { isHold } from './hold';
import { counting, rests, runCalendar, versionOf, type DayResult, type Version } from './progress';
import { doneToday, restingToday, type RunView } from './run-view';
import { OURS, SUGGESTED_CHALLENGES } from './suggested';
import { EXERCISES, type ExerciseId } from '@/exercises/registry';
import { equal } from '@/lib/equal';
import { capitalise } from '@/lib/text';
import type * as schema from '@/storage/schema';
import { addDays, daysBetween, type Day } from '@/lib/day';
import { isRestDay } from '@/workout/plan/schedule';
import type { LoggedSet } from '@/workout/plan/logged-set';
import type { LogTarget } from '@/workout/store';
import {
  expand,
  sessionOn,
  readChallengePlan,
  type FlatSteps,
  type Session,
} from '@/workout/plan/plan';
import { recordedSession } from '@/workout/plan/recorded';
import { countedWorkouts, setAmounts, workoutResults } from '@/workout/plan/results';

export type Library = {
  challenges: readonly (typeof schema.challenges.$inferSelect)[];
  versions: readonly (typeof schema.challengeVersions.$inferSelect)[];
  runs: readonly (typeof schema.runs.$inferSelect)[];
  workouts: readonly (typeof schema.workouts.$inferSelect)[];
  sets: ReadonlyMap<string, readonly LoggedSet[]>;
};

type Readable = Version & { name: string };

type DayAmounts = {
  version: Readable;
  done: readonly number[];
  sets: readonly LoggedSet[];
  session: Session | null;
};

type ActiveRun = {
  challengeId: string;
  runId: string;
  arenaId: string | null;
  origin: Library['challenges'][number]['origin'];
  challenge: Readable;
  run: RunView;
  today: DayAmounts | null;
};

export type Joined = ActiveRun & {
  amounts: readonly DayAmounts[];
};
export type Unavailable = {
  challengeId: string;
  runId: string;
  arenaId: string | null;
  name: string;
  challenge: null;
};
export type Yours = ActiveRun | Unavailable;

export function readVersion(row: Library['versions'][number]): Readable | null {
  const kept = parsed.get(row);
  if (kept !== undefined) return kept;
  const plan = readChallengePlan(row.plan, row.days, row.dailyTotal);
  const { id, name, days, dailyTotal, restartOnMiss } = row;
  const version = plan && { id, name, days, dailyTotal, restartOnMiss, ...plan };
  parsed.set(row, version);
  return version;
}
const parsed = new WeakMap<Library['versions'][number], Readable | null>();

function amountsOn(
  versions: readonly Readable[],
  version: Readable,
  { shown, total, sets: day }: DayResult,
  number: number,
): DayAmounts {
  const at = versions.find(({ id }) => id === shown?.versionId) ?? version;
  if (!shown && isRestDay(at, number)) return { version: at, done: [], sets: day, session: null };
  const session = shown
    ? recordedSession(at, total === undefined ? day : day.slice(-1), number)
    : sessionOn(at, number);
  const steps = expand(session);
  const done = total !== undefined ? [total] : setAmounts(steps, workoutResults(steps, day));
  return { version: at, done, sets: day, session };
}

const read = (library: Library) => ({
  library,
  versions: library.versions.map((row) => ({ row, version: readVersion(row) })),
  sets: library.sets,
});
type Read = ReturnType<typeof read>;

function runInput(
  { library, ...stored }: Read,
  run: Library['runs'][number],
  wanted?: string | null,
) {
  const challenge = library.challenges.find(({ id }) => id === run.challengeId);
  if (!challenge) return null;
  const rows = stored.versions.filter(({ row }) => row.challengeId === challenge.id);
  const kept = rows.map(({ row, version }) => ({
    id: row.id,
    number: row.number,
    rests: rests(version),
  }));
  const found = rows.find(({ row }) => row.id === (wanted ?? versionOf(run, challenge, kept)));
  const versions = rows.flatMap((v) => v.version ?? []);
  const workouts = library.workouts.filter(
    (w) => w.runId === run.id && versions.some(({ id }) => id === w.versionId),
  );
  return {
    challenge,
    found,
    version: found?.version ?? null,
    versions,
    input: { run, versions, workouts, sets: stored.sets },
  };
}

export const supersedes = (
  arena: Library['runs'][number],
  days: number,
  run: Library['runs'][number],
  today: Day,
) =>
  arena.groupChallengeId !== null &&
  arena.endedOn === null &&
  arena.challengeId === run.challengeId &&
  run.groupChallengeId === null &&
  run.endedOn === null &&
  arena.startedOn <= today &&
  today < addDays(arena.startedOn, days);

export type During = { workoutId: string; versionId: string | null };

function yours(
  { library, ...stored }: Read,
  run: Library['runs'][number],
  today: Day,
  during?: During,
): Yours | null {
  const at = runInput({ library, ...stored }, run, during?.versionId);
  if (!at) return null;
  const arenaId = run.groupChallengeId;
  const { challenge, found, version, versions, input } = at;
  if (challenge.retiredAt !== null) return null;
  const length = (arena: Library['runs'][number]) =>
    stored.versions.find(({ row }) => row.id === arena.pinnedVersionId)?.row.days ?? 0;
  if (library.runs.some((arena) => supersedes(arena, length(arena), run, today))) return null;
  if (!version) {
    const name = found?.row.name ?? '';
    return run.endedOn
      ? null
      : { challengeId: challenge.id, runId: run.id, arenaId, name, challenge: null };
  }
  const { days, state } = runCalendar(
    during ? counting({ ...input, version }, during.workoutId) : { ...input, version },
    today,
  );
  if (state.state !== 'active') return null;
  const stretch = days.filter(({ from }) => from === state.from);
  const now = stretch[stretch.length - 1];
  return {
    challengeId: challenge.id,
    runId: run.id,
    arenaId,
    origin: challenge.origin,
    challenge: version,
    run: {
      id: run.id,
      day: state.day,
      days: version.days,
      from: state.from,
      progress: stretch.map(({ result }) => result.share),
      ...(run.startedOn > today && { startsIn: daysBetween(today, run.startedOn) }),
      ...(version.schedule && {
        restDays: version.schedule.flatMap((day, i) => (day === 'rest' ? [i] : [])),
      }),
    },
    today: now ? amountsOn(versions, version, now.result, now.number) : null,
  };
}

export function runById(library: Library, runId: string, today: Day, during?: During) {
  const run = library.runs.find(({ id }) => id === runId);
  return run ? yours(read(library), run, today, during) : null;
}

const order = (entry: Yours) =>
  !entry.challenge ? 2 : doneToday(entry.run) || restingToday(entry.run) ? 1 : 0;

let last: readonly Yours[] = [];

export function runsOn(library: Library, day: Day, only?: ReadonlySet<string>) {
  const stored = read(library);
  return library.runs.flatMap((run) =>
    only && !only.has(run.id) ? [] : (yours(stored, run, day) ?? []),
  );
}

export function yourRuns(library: Library, today: Day) {
  const was = new Map(last.map((entry) => [entry.runId, entry]));
  last = runsOn(library, today)
    .map((entry) => {
      const kept = was.get(entry.runId);
      return kept && equal(kept, entry) ? kept : entry;
    })
    .sort((a, b) => order(a) - order(b));
  return last;
}

const current = (library: Library, challenge: Library['challenges'][number]) => {
  const row = library.versions.find(({ id }) => id === challenge.currentVersionId);
  return row ? readVersion(row) : null;
};

export function ownChallenges(library: Library) {
  return library.challenges.flatMap((row) => {
    const version = row.owner !== OURS && row.retiredAt === null && current(library, row);
    return version ? [{ id: row.id, version }] : [];
  });
}

export function readyMade(library: Library) {
  return SUGGESTED_CHALLENGES.flatMap(({ id }) => {
    const row = library.challenges.find((c) => c.id === id);
    const version = row && row.retiredAt === null && current(library, row);
    return version ? [{ id, version }] : [];
  });
}

export const complexOnes = (library: Library) =>
  ownChallenges(library).flatMap(({ id, version }) => (countsToLimit(version.parts) ? [id] : []));

export function arenaRun(library: Library, arenaId: string, today: Day) {
  const cycles = library.runs
    .filter((one) => one.groupChallengeId === arenaId && !(one.endedOn && one.endedOn <= today))
    .sort((a, b) => a.startedOn.localeCompare(b.startedOn));
  const run = cycles.findLast((one) => one.startedOn <= today) ?? cycles[0];
  return run ? (challengePage(library, run.challengeId, today, run.id)?.joined ?? null) : null;
}

export function catalog(library: Library, running: readonly Yours[]): CatalogEntry[] {
  const made = library.challenges.filter(({ owner }) => owner !== OURS);
  return [...SUGGESTED_CHALLENGES, ...made].flatMap(({ id }) => {
    const row = library.challenges.find((c) => c.id === id);
    const version = row && row.retiredAt === null && current(library, row);
    const busy = running.some(({ challengeId }) => challengeId === id);
    return version && !busy ? [toEntry(id, version)] : [];
  });
}

export function challengePage(library: Library, id: string, today: Day, runId?: string) {
  const row = library.challenges.find((c) => c.id === id);
  if (!row) return null;
  const runs = library.runs.filter((run) => run.challengeId === id);
  const stored = read(library);
  const going = runs.flatMap((run) => yours(stored, run, today) ?? []);
  const mine =
    runId === undefined
      ? (going.at(-1) ?? null)
      : (going.find((entry) => entry.runId === runId) ??
        (runs.some(({ id, groupChallengeId }) => id === runId && groupChallengeId === null)
          ? going.find((entry) => entry.arenaId !== null)
          : null) ??
        null);
  const challenge = mine ? mine.challenge : current(library, row);
  const length = challenge?.days === 1 ? 'ONE GO' : `${challenge?.days} DAYS · DAY 1 IS TODAY`;
  const archived = row.retiredAt !== null;
  const inArena = runs.some(
    ({ groupChallengeId, endedOn }) => groupChallengeId !== null && endedOn === null,
  );
  let joined: Joined | null = null;
  if (mine?.challenge) {
    const run = runs.find(({ id }) => id === mine.runId);
    const at = run && runInput(stored, run);
    if (at?.version) {
      const { days, state } = runCalendar({ ...at.input, version: at.version }, today);
      joined = {
        ...mine,
        amounts: days
          .filter(({ from }) => from === state.from)
          .map(({ result, number }) => amountsOn(at.versions, mine.challenge, result, number)),
      };
    }
  }
  return {
    name: mine?.challenge
      ? mine.challenge.name
      : (mine?.name ?? library.versions.find(({ id }) => id === row.currentVersionId)?.name ?? ''),
    challenge,
    current: current(library, row),
    guidance: SUGGESTED_CHALLENGES.find(({ versionId }) => versionId === challenge?.id),
    runId: mine?.runId ?? null,
    arenaId: mine?.arenaId ?? null,
    joined,
    lastStart: runs.reduce<Day | null>(
      (last, run) => (last === null || run.startedOn > last ? run.startedOn : last),
      null,
    ),
    archived,
    inArena,
    archivable: row.owner !== OURS && !archived && !inArena,
    editable: row.owner !== OURS && !archived && challenge !== null,
    suggested: row.owner === OURS,
    status: archived ? 'ARCHIVED' : `${row.owner === OURS ? 'SUGGESTED · ' : ''}${length}`,
  };
}

const FREE_LOG: LogTarget = { runId: null, versionId: null };

export function sessionChallenge(library: Library, id: string, day: Day, during?: During) {
  const exercise = ONE_GO.find((one) => one === id);
  if (exercise) return { challenge: oneGo(exercise), run: null, target: FREE_LOG };
  const entry = runById(library, id, day, during);
  const joined = entry?.challenge ? entry : null;
  return {
    challenge:
      joined && joined.run.day >= 1 && !isRestDay(joined.challenge, joined.run.day)
        ? joined.challenge
        : null,
    run: joined?.run ?? null,
    target: { runId: id, versionId: joined?.challenge.id ?? null },
  };
}

export type LogRow = {
  workoutId: string;
  name: string;
  exercises: readonly ExerciseId[];
  startedAt: number;
  tzOffsetMin: number;
  free: boolean;
  runDay: { number: number; of: number } | null;
  reps: number;
  heldMs: number;
  held: boolean;
  steps: FlatSteps | null;
  sets: readonly LoggedSet[];
};

export function dayLog(library: Library, day: Day, today: Day): LogRow[] {
  const shown = countedWorkouts(library.workouts, library.sets)
    .filter((w) => w.day === day)
    .sort((a, b) => a.startedAt - b.startedAt);
  if (shown.length === 0) return [];
  const stored = read(library);
  const calendars = new Map<string, ReturnType<typeof runCalendar> | null>();
  const calendarOf = (run: Library['runs'][number]) => {
    if (!calendars.has(run.id)) {
      const at = runInput(stored, run);
      calendars.set(
        run.id,
        at?.version ? runCalendar({ ...at.input, version: at.version }, today) : null,
      );
    }
    return calendars.get(run.id) ?? null;
  };
  return shown.map((workout) => {
    const sets = [...(stored.sets.get(workout.id) ?? [])].sort((a, b) => a.startedAt - b.startedAt);
    const exercises = [...new Set(sets.map((set) => set.exercise))];
    const base = {
      workoutId: workout.id,
      exercises,
      startedAt: workout.startedAt,
      tzOffsetMin: workout.tzOffsetMin,
      reps: sets.reduce((sum, set) => sum + set.reps, 0),
      heldMs: sets.reduce((sum, set) => sum + set.heldMs, 0),
      held: exercises.length > 0 && exercises.every(isHold),
      sets,
    };
    const run = library.runs.find(({ id }) => id === workout.runId);
    if (!run) {
      const exercise = exercises.at(0);
      return {
        ...base,
        name: exercise ? capitalise(EXERCISES[exercise].name) : '',
        free: true,
        runDay: null,
        steps: exercise ? expand(sessionOn(oneGo(exercise), 1)) : null,
      };
    }
    const tried = stored.versions.find(({ row }) => row.id === workout.versionId);
    const calendar = calendarOf(run);
    const number = calendar?.days.find((d) => d.day === day)?.number;
    return {
      ...base,
      name: tried?.row.name ?? '',
      free: false,
      runDay: number && tried?.version ? { number, of: tried.version.days } : null,
      steps: tried?.version ? expand(recordedSession(tried.version, sets, number ?? 0)) : null,
    };
  });
}
