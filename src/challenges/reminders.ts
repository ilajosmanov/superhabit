import { dayNumber, playing, roundsOn, SETTLED, type Planned, type Running } from './arena-rounds';
import { runsOn, type Library } from './library-view';
import { todayState } from './run-view';
import { listed, taskOf } from './today-plan';
import { today, type Day } from '@/lib/day';
import { sessionOn } from '@/workout/plan/plan';
import { isRestDay } from '@/workout/plan/schedule';

export type Reminder = {
  id: string;
  at: number;
  channel: 'reminders' | 'arenas';
  title: string;
  body: string;
  url: string;
};

const MORNING = 9;
const LAST_CALL = 21;
const AHEAD = 7;
const AWAY = [3, 7];

const urlOf = ({ arenaId, challengeId, runId }: Running) =>
  arenaId ? `/arena/${arenaId}` : `/challenge/${challengeId}?run=${runId}`;

const endsOnMiss = ({ arenaId, challenge }: Running) => arenaId !== null || challenge.restartOnMiss;

const byRun = (entries: readonly Running[]) =>
  new Map(entries.map((entry) => [entry.runId, entry]));

function morning(training: readonly Planned[], ahead: number, day: Day, at: number): Reminder {
  const base = { id: `morning-${day}`, at, channel: 'reminders' as const };
  if (training.length > 1)
    return {
      ...base,
      title: `${training.length} workouts today`,
      body: listed(training.map(({ challenge }) => challenge.name)),
      url: '/',
    };
  const [entry] = training;
  const number = dayNumber(entry, ahead);
  return {
    ...base,
    title: entry.challenge.name,
    body: `Day ${number} of ${entry.run.days} · ${taskOf(sessionOn(entry.challenge, number))}`,
    url: urlOf(entry),
  };
}

const lastCall = (arenaId: string, name: string, day: Day, at: number): Reminder => ({
  id: `last-call-${arenaId}-${day}`,
  at,
  channel: 'arenas',
  title: name,
  body: "Today's workout isn't done yet. Miss it and you're out.",
  url: `/arena/${arenaId}`,
});

const away = (ahead: number, day: Day, at: number, waiting: boolean): Reminder => ({
  id: `away-${day}`,
  at,
  channel: 'reminders',
  title: ahead === 7 ? "It's been a week" : "It's been a few days",
  body: waiting ? 'Your challenges are waiting.' : 'Pick a new challenge and start today.',
  url: '/',
});

export function remindersOf(
  library: Library,
  now: Date,
  arenaEnds: ReadonlyMap<string, Day> = new Map(),
): Reminder[] {
  // shortcut: instants are fixed in the zone the app last opened in, so after travel they fire at
  // the old zone's hours until the next open; upgrade if travelling users report wrong times.
  const at = (ahead: number, hour: number) =>
    new Date(now.getFullYear(), now.getMonth(), now.getDate() + ahead, hour).getTime();
  const dayOf = (ahead: number) => today(new Date(at(ahead, 12)));
  const runs = roundsOn(library, dayOf(0), arenaEnds);
  const live = runs.filter(({ shift }) => shift === 0);
  const ids = new Set(live.map(({ runId }) => runId));
  const views = new Map<number, ReadonlyMap<string, Running>>([[0, byRun(live)]]);

  function viewOn(ahead: number) {
    const kept = views.get(ahead);
    if (kept) return kept;
    const view = byRun(playing(runsOn(library, dayOf(ahead), ids)));
    views.set(ahead, view);
    return view;
  }

  const goesOn = (entry: Planned, ahead: number) =>
    entry.until === null ? viewOn(ahead).has(entry.runId) : dayOf(ahead) <= entry.until;

  function due(entry: Planned, ahead: number) {
    const number = dayNumber(entry, ahead);
    if (number < 1 || !goesOn(entry, ahead)) return false;
    const seen = viewOn(ahead).get(entry.runId);
    return seen ? !SETTLED.has(todayState(seen.run)) : !isRestDay(entry.challenge, number);
  }

  const dueBefore = (entry: Planned, ahead: number) =>
    Array.from({ length: ahead }, (_, before) => before).some((before) => due(entry, before));

  const sameArena = (entry: Planned) =>
    entry.arenaId === null ? [entry] : runs.filter(({ arenaId }) => arenaId === entry.arenaId);

  const trains = (entry: Planned, ahead: number) =>
    due(entry, ahead) &&
    !(endsOnMiss(entry) && sameArena(entry).some((round) => dueBefore(round, ahead)));

  const reminders: Reminder[] = [];
  for (let ahead = 0; ahead < AHEAD; ahead++) {
    const training = runs.filter((entry) => trains(entry, ahead));
    if (training.length > 0 && at(ahead, MORNING) > now.getTime())
      reminders.push(morning(training, ahead, dayOf(ahead), at(ahead, MORNING)));
    if (at(ahead, LAST_CALL) <= now.getTime()) continue;
    for (const { arenaId, challenge } of training)
      if (arenaId)
        reminders.push(lastCall(arenaId, challenge.name, dayOf(ahead), at(ahead, LAST_CALL)));
  }
  for (const ahead of AWAY) {
    if (runs.some((entry) => trains(entry, ahead))) continue;
    const waiting = runs.some(
      (entry) => goesOn(entry, ahead) && !(entry.arenaId !== null && dueBefore(entry, ahead)),
    );
    if (waiting && !runs.some((entry) => dueBefore(entry, ahead))) continue;
    reminders.push(away(ahead, dayOf(ahead), at(ahead, MORNING), waiting));
  }
  return reminders.sort((a, b) => a.at - b.at);
}
