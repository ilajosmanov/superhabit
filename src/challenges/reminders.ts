import type { Unavailable, Yours } from './library-view';
import { todayState } from './run-view';
import { taskOf } from './today-plan';
import { today } from '@/lib/day';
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

type Running = Exclude<Yours, Unavailable>;

const urlOf = ({ arenaId, challengeId, runId }: Running) =>
  arenaId ? `/arena/${arenaId}` : `/challenge/${challengeId}?run=${runId}`;

const listed = (names: readonly string[]) =>
  names.length === 1 ? names[0] : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;

function dayNumber({ run }: Running, ahead: number) {
  return run.day > 0 ? run.day + ahead : ahead - (run.startsIn ?? 0) + 1;
}

function due(entry: Running, ahead: number) {
  const number = dayNumber(entry, ahead);
  if (number < 1 || number > entry.run.days || isRestDay(entry.challenge, number)) return false;
  if (ahead > 0) return true;
  const state = todayState(entry.run);
  return state === 'due' || state === 'started';
}

const endsOnMiss = ({ arenaId, challenge }: Running) => arenaId !== null || challenge.restartOnMiss;

const missedArena = ({ arenaId, run }: Running) =>
  arenaId !== null &&
  run.progress.slice(0, run.day - 1).some((share, i) => share < 1 && !run.restDays?.includes(i));

function trains(entry: Running, ahead: number) {
  if (!due(entry, ahead)) return false;
  if (!endsOnMiss(entry)) return true;
  for (let before = 0; before < ahead; before++) if (due(entry, before)) return false;
  return true;
}

function morning(training: readonly Running[], ahead: number, at: number, day: string): Reminder {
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

export function remindersOf(running: readonly Yours[], now: Date): Reminder[] {
  const runs = running.filter(
    (entry): entry is Running => entry.challenge !== null && !missedArena(entry),
  );
  // shortcut: instants are fixed in the zone the app last opened in, so after travel they fire at
  // the old zone's hours until the next open; upgrade if travelling users report wrong times.
  const at = (ahead: number, hour: number) =>
    new Date(now.getFullYear(), now.getMonth(), now.getDate() + ahead, hour).getTime();
  const dayOf = (ahead: number) => today(new Date(at(ahead, 12)));
  const reminders: Reminder[] = [];
  for (let ahead = 0; ahead < AHEAD; ahead++) {
    const day = dayOf(ahead);
    const training = runs.filter((entry) => trains(entry, ahead));
    if (training.length > 0 && at(ahead, MORNING) > now.getTime())
      reminders.push(morning(training, ahead, at(ahead, MORNING), day));
    if (at(ahead, LAST_CALL) <= now.getTime()) continue;
    for (const entry of training)
      if (entry.arenaId)
        reminders.push({
          id: `last-call-${entry.arenaId}-${day}`,
          at: at(ahead, LAST_CALL),
          channel: 'arenas',
          title: entry.challenge.name,
          body: "Today's workout isn't done yet. Miss it and you're out.",
          url: `/arena/${entry.arenaId}`,
        });
  }
  for (const ahead of AWAY)
    if (!runs.some((entry) => trains(entry, ahead)))
      reminders.push({
        id: `away-${dayOf(ahead)}`,
        at: at(ahead, MORNING),
        channel: 'reminders',
        title: ahead === 7 ? "It's been a week" : "It's been a few days",
        body:
          runs.length > 0
            ? 'Your challenges are waiting.'
            : 'Pick a new challenge and start today.',
        url: '/',
      });
  return reminders.sort((a, b) => a.at - b.at);
}
