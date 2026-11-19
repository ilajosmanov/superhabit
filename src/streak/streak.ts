import { addDays, type Day } from '@/lib/day';
import { countedWorkouts } from '@/workout/plan/results';

export type DayKind = 'alive' | 'rest' | 'frozen' | 'missed' | 'open' | 'before' | 'future';

type FreezeEvent = { id: string; day: Day; kind: 'earned' | 'used' };

export const EARN_EVERY = 7;
export const HOLD = 2;
export type Streak = {
  current: number;
  best: number;
  trained: boolean;
  freezes: boolean;
  held: number;
  toNext: number | null;
  lost: number;
  status: 'done' | 'rest' | 'atRisk' | 'slipped' | 'start';
  kind: (day: Day) => DayKind;
  events: FreezeEvent[];
};

export function aliveDays(
  workouts: readonly { id: string; day: Day; status: string }[],
  sets: ReadonlyMap<string, readonly { reps: number; heldMs: number }[]>,
): Day[] {
  return countedWorkouts(workouts, sets).map((workout) => workout.day);
}

export function streak(
  alive: Iterable<Day>,
  today: Day,
  freezes = false,
  rest: Iterable<Day> = [],
): Streak {
  const done = new Set(alive);
  const recovery = new Set(rest);
  const kinds = new Map<Day, DayKind>();
  const events: FreezeEvent[] = [];
  const record = (kind: FreezeEvent['kind'], day: Day) => {
    if (day < today) events.push({ id: `${kind}:${day}`, day, kind });
  };
  let current = 0;
  let best = 0;
  let held = 0;
  let count = 0;
  let lost = 0;

  const first = [...done].filter((day) => day <= today).sort()[0];
  for (let day = first; first && day <= today; day = addDays(day, 1)) {
    if (done.has(day)) {
      kinds.set(day, 'alive');
      current += 1;
      count += 1;
      if (count === EARN_EVERY) {
        count = 0;
        if (freezes && held < HOLD) {
          held += 1;
          record('earned', day);
        }
      }
    } else if (recovery.has(day)) {
      kinds.set(day, 'rest');
    } else if (day === today) {
      kinds.set(day, 'open');
    } else if (held > 0) {
      kinds.set(day, 'frozen');
      held -= 1;
      current += 1;
      count = 0;
      record('used', day);
    } else {
      kinds.set(day, 'missed');
      if (day === addDays(today, -1)) lost = current;
      current = 0;
      count = 0;
    }
    best = Math.max(best, current);
  }

  const kind = (day: Day): DayKind =>
    day > today
      ? 'future'
      : (kinds.get(day) ?? (recovery.has(day) ? 'rest' : day === today ? 'open' : 'before'));
  const status =
    kind(today) === 'alive'
      ? 'done'
      : kind(today) === 'rest'
        ? 'rest'
        : current > 0
          ? 'atRisk'
          : lost > 0
            ? 'slipped'
            : 'start';
  return {
    current,
    best,
    freezes,
    trained: done.size > 0,
    held,
    toNext: held === HOLD ? null : EARN_EVERY - count,
    lost,
    status,
    kind,
    events,
  };
}
