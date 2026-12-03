import { runsOn, type Library, type Unavailable, type Yours } from './library-view';
import { todayState } from './run-view';
import { addDays, daysBetween, type Day } from '@/lib/day';
import { isRestDay } from '@/workout/plan/schedule';

export type Running = Exclude<Yours, Unavailable>;
export type Planned = Running & { shift: number; until: Day | null };
type Row = Library['runs'][number];

export const SETTLED = new Set(['done', 'rest']);

const missedArena = ({ arenaId, run }: Running) =>
  arenaId !== null &&
  run.progress.slice(0, run.day - 1).some((share, i) => share < 1 && !run.restDays?.includes(i));

export const playing = (entries: readonly Yours[]) =>
  entries.filter((entry): entry is Running => entry.challenge !== null && !missedArena(entry));

export function dayNumber({ run, shift }: Pick<Planned, 'run' | 'shift'>, ahead: number) {
  const step = ahead + shift;
  const number = run.day > 0 ? run.day + step : step - (run.startsIn ?? 0) + 1;
  return number > run.days ? ((number - 1) % run.days) + 1 : number;
}

const newestFirst = (a: Row, b: Row) => b.startedOn.localeCompare(a.startedOn);

const cancelled = ({ startedOn, endedOn }: Row) => endedOn !== null && endedOn < startedOn;

function roundEnd(library: Library, row: Row) {
  const days = library.versions.find(({ id }) => id === row.pinnedVersionId)?.days;
  if (days === undefined) return null;
  const last = addDays(row.startedOn, days - 1);
  const [entry] = playing(runsOn(library, last, new Set([row.id])));
  return { last, settled: entry && SETTLED.has(todayState(entry.run)) ? entry : null };
}

function missedLastRound(library: Library, row: Row) {
  const [before] = library.runs
    .filter(
      (other) =>
        other.groupChallengeId === row.groupChallengeId &&
        other.startedOn < row.startedOn &&
        !cancelled(other),
    )
    .sort(newestFirst);
  const end = before && roundEnd(library, before);
  return !!end && end.last < row.startedOn && end.settled === null;
}

function untilOf(library: Library, row: Row, arenaEnds: ReadonlyMap<string, Day>) {
  const end = row.groupChallengeId === null ? undefined : arenaEnds.get(row.groupChallengeId);
  if (end === undefined || row.endedOn !== null) return null;
  const [next] = library.runs
    .filter(
      (other) => other.groupChallengeId === row.groupChallengeId && other.startedOn > row.startedOn,
    )
    .map(({ startedOn }) => addDays(startedOn, -1))
    .sort();
  return next !== undefined && next < end ? next : end;
}

function projected(library: Library, day: Day, arenaId: string, until: Day): Planned[] {
  const [row] = library.runs
    .filter(({ groupChallengeId, endedOn }) => groupChallengeId === arenaId && endedOn === null)
    .sort(newestFirst);
  const end = row && roundEnd(library, row);
  if (!end?.settled || end.last >= day) return [];
  const round = { ...end.settled, shift: daysBetween(end.last, day), until };
  for (let back = 1; back < round.shift; back++)
    if (!isRestDay(round.challenge, dayNumber(round, -back))) return [];
  return [round];
}

export function roundsOn(
  library: Library,
  day: Day,
  arenaEnds: ReadonlyMap<string, Day>,
): Planned[] {
  const rows = new Map(library.runs.map((row) => [row.id, row]));
  const live = playing(runsOn(library, day)).flatMap((entry) => {
    const row = rows.get(entry.runId);
    if (!row || (entry.arenaId !== null && missedLastRound(library, row))) return [];
    return [{ ...entry, shift: 0, until: untilOf(library, row, arenaEnds) }];
  });
  const carried = [...arenaEnds].flatMap(([arenaId, until]) =>
    live.some((entry) => entry.arenaId === arenaId) ? [] : projected(library, day, arenaId, until),
  );
  return [...live, ...carried];
}
