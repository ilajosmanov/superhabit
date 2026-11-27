import { addDays, isTimestamp, type Day } from '@/lib/day';
import { readChallengePlan } from '@/workout/plan/plan';
import type { LoggedSet } from '@/workout/plan/logged-set';
import { rests, runCalendar, type Run, type Version, type Workout } from './progress';

export type RestLibrary = {
  challenges: readonly { id: string; currentVersionId: string; retiredAt: number | null }[];
  versions: readonly {
    id: string;
    challengeId: string;
    number: number;
    createdAt: number;
    days: number;
    dailyTotal: boolean;
    restartOnMiss: boolean;
    plan: unknown;
  }[];
  runs: readonly (Run & { challengeId: string })[];
  workouts: readonly (Workout & { tz?: string | null })[];
  sets: ReadonlyMap<string, readonly LoggedSet[]>;
};

function dateInWorkoutZone(workouts: RestLibrary['workouts']) {
  const latest = workouts.reduce<RestLibrary['workouts'][number] | undefined>(
    (last, row) =>
      row.status === 'done' &&
      (!last ||
        row.startedAt > last.startedAt ||
        (row.startedAt === last.startedAt && row.id > last.id))
        ? row
        : last,
    undefined,
  );
  const options = { year: 'numeric', month: '2-digit', day: '2-digit' } as const;
  let format: Intl.DateTimeFormat;
  try {
    format = new Intl.DateTimeFormat('en-CA', { ...options, timeZone: latest?.tz ?? undefined });
  } catch {
    format = new Intl.DateTimeFormat('en-CA', { ...options, timeZone: 'UTC' });
  }
  return (timestamp: number) => format.format(timestamp);
}

export function restDays<Row extends RestLibrary['versions'][number]>(
  library: Omit<RestLibrary, 'versions'> & { versions: readonly Row[] },
  today: Day,
  readVersion: (row: Row) => Version | null = (row) => {
    const plan = readChallengePlan(row.plan, row.days, row.dailyTotal);
    return (
      plan && {
        id: row.id,
        days: row.days,
        dailyTotal: row.dailyTotal,
        restartOnMiss: row.restartOnMiss,
        ...plan,
      }
    );
  },
): Day[] {
  if (library.runs.length === 0) return [];
  const dayOf = dateInWorkoutZone(library.workouts);
  const challengeIds = new Set(library.runs.map((run) => run.challengeId));
  if (
    library.challenges.some(
      (row) => challengeIds.has(row.id) && row.retiredAt !== null && !isTimestamp(row.retiredAt),
    ) ||
    library.versions.some((row) => challengeIds.has(row.challengeId) && !isTimestamp(row.createdAt))
  )
    return [];
  const sets = library.sets;
  const storedVersions = library.versions
    .filter((row) => challengeIds.has(row.challengeId))
    .map((row) => ({ row, version: readVersion(row), publishedOn: dayOf(row.createdAt) }));
  const obligations = new Map<Day, boolean>();
  for (const run of library.runs) {
    const challenge = library.challenges.find((c) => c.id === run.challengeId);
    const archivedOn = challenge?.retiredAt == null ? null : dayOf(challenge.retiredAt);
    const until = [today, run.endedOn, archivedOn]
      .filter((day): day is Day => day !== null)
      .sort()[0];
    if (run.startedOn > until) continue;
    const rows = storedVersions
      .filter(({ row }) => row.challengeId === run.challengeId)
      .sort(
        (a, b) =>
          a.row.createdAt - b.row.createdAt ||
          a.row.number - b.row.number ||
          a.row.id.localeCompare(b.row.id),
      );
    const versions = rows.flatMap((row) => row.version ?? []);
    const workouts = library.workouts.filter(
      (workout) => workout.runId === run.id && versions.some((v) => v.id === workout.versionId),
    );
    const calendars = new Map<string, Map<Day, boolean>>();
    for (let day = run.startedOn; day <= until; day = addDays(day, 1)) {
      const found = run.pinnedVersionId
        ? rows.find(({ row }) => row.id === run.pinnedVersionId)
        : rows.findLast(({ publishedOn, version }) => publishedOn <= day && !rests(version));
      const version = found?.version;
      if (!challenge || !version) {
        obligations.set(day, false);
        continue;
      }
      let calendar = calendars.get(version.id);
      if (!calendar) {
        calendar = new Map(
          runCalendar({ run, version, versions, workouts, sets }, until).days.map((entry) => [
            entry.day,
            entry.result.rest === true,
          ]),
        );
        calendars.set(version.id, calendar);
      }
      const entry = calendar.get(day);
      if (entry === undefined) {
        if (run.pinnedVersionId !== null) break;
        const next = rows.find(({ publishedOn, version }) => publishedOn > day && !rests(version));
        if (!next || next.publishedOn > until) break;
        day = addDays(next.publishedOn, -1);
        continue;
      }
      const rest = run.pinnedVersionId !== null && entry;
      obligations.set(day, (obligations.get(day) ?? true) && rest);
    }
  }
  return [...obligations].flatMap(([day, rest]) => (rest ? [day] : []));
}
