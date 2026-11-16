import { addDays, type Day } from '@/lib/day';
import { type LoggedSet } from '@/workout/plan/logged-set';
import { expand, sessionOn, type Parts, type ScheduledDay } from '@/workout/plan/plan';
import { firstTrainingDay, isRestDay } from '@/workout/plan/schedule';
import { setShare, shareDone, workoutResults } from '@/workout/plan/results';

export type Workout = {
  id: string;
  runId: string | null;
  versionId: string | null;
  day: Day;
  status: 'open' | 'done';
  startedAt: number;
};
export type Run = {
  id: string;
  startedOn: Day;
  endedOn: Day | null;
  endReason: 'left' | null;
  pinnedVersionId: string | null;
};
export type Version = {
  id: string;
  days: number;
  dailyTotal: boolean;
  restartOnMiss: boolean;
  parts: Parts;
  schedule?: readonly ScheduledDay[];
};
export type ProgressInput = {
  run: Run;
  /** Resolved with versionOf; historical versions are also needed for recorded workouts. */
  version: Version;
  versions: readonly Version[];
  workouts: readonly Workout[];
  sets: ReadonlyMap<string, readonly LoggedSet[]>;
};
export type DayResult = {
  /** Recovery is neutral: never exercise credit or a missed obligation. */
  rest?: true;
  done: boolean;
  share: number;
  shown: Workout | null;
  /** A daily total's sum over the day's tries (reps, or seconds held); absent for other challenges. */
  total?: number;
  /** The sets the day shows: the shown try's, or every set a daily total summed. */
  sets: readonly LoggedSet[];
};
type RunDay = { day: Day; number: number; from: Day; result: DayResult };
type RunState = { state: 'active' | 'finished' | 'left'; day: number; from: Day };

export const versionOf = (
  run: Pick<Run, 'pinnedVersionId'>,
  challenge: { currentVersionId: string },
) => run.pinnedVersionId ?? challenge.currentVersionId;

function workoutVersion(input: ProgressInput, workout: Workout) {
  const version =
    workout.versionId === input.version.id
      ? input.version
      : input.versions.find(({ id }) => id === workout.versionId);
  if (!version) throw new Error(`Missing version for workout ${workout.id}`);
  return version;
}

function workoutShare(input: ProgressInput, workout: Workout, sets: readonly LoggedSet[]) {
  const version = workoutVersion(input, workout);
  const steps = expand(sessionOn(version, firstTrainingDay(version)));
  return shareDone(steps, workoutResults(steps, sets));
}

/**
 * The input with one open workout counted as if it were Done: what the day will be once it is saved, by
 * the same rules (a daily total adds it, a later partial try still shows, a completed day stays done).
 */
// shortcut: only sets already written count; one whose write failed is missing from the preview until
// the log writes it again. Overlay the session's own results if writes fail in practice.
export const counting = (input: ProgressInput, workoutId: string): ProgressInput => ({
  ...input,
  workouts: input.workouts.map((w) => (w.id === workoutId ? { ...w, status: 'done' } : w)),
});

/** Score while walking the calendar, which owns run numbering and restarts. */
function resultOn(input: ProgressInput, day: Day): DayResult {
  const grouped = input.sets;
  const tries = input.workouts
    .filter((w) => w.runId === input.run.id && w.day === day && w.status === 'done')
    .sort((a, b) => a.startedAt - b.startedAt || a.id.localeCompare(b.id));
  const latest = tries.at(-1);
  if (!latest) return { done: false, share: 0, shown: null, sets: [] };

  // Each try keeps its own scoring mode. A daily total adds every daily try's amount and reads the sum
  // against each set's own logged goal: an edit takes effect from the next set, and a day once complete
  // stays done (`complete` below). Holds add in milliseconds, so the sum is exact.
  let dailyShare = 0;
  // One running sum per exercise: an edit that swaps the exercise starts a new sum, not reps + ms.
  const amounts = new Map<string, number>();
  let amount = 0;
  const counted: LoggedSet[] = [];
  const results = tries.map((workout) => {
    const prescribed = workoutVersion(input, workout);
    const sets = grouped.get(workout.id) ?? [];
    if (!prescribed.dailyTotal) return { workout, share: workoutShare(input, workout, sets) };
    const steps = expand(sessionOn(prescribed, firstTrainingDay(prescribed)));
    for (const set of sets) {
      if (set.exercise !== steps[0].exercise || steps[set.planStep]?.exercise !== set.exercise)
        continue;
      amount =
        (amounts.get(set.exercise) ?? 0) + (set.goal.type === 'seconds' ? set.heldMs : set.reps);
      amounts.set(set.exercise, amount);
      dailyShare = setShare(set.goal, set.goal.type === 'seconds' ? amount / 1000 : amount);
      counted.push(set);
    }
    return { workout, share: dailyShare };
  });
  const complete = results.findLast(({ share }) => share >= 1);
  const daily = workoutVersion(input, latest).dailyTotal;
  const shown = daily
    ? results[results.length - 1]
    : (results.findLast(
        ({ workout, share }) => share >= 1 && !workoutVersion(input, workout).dailyTotal,
      ) ?? results[results.length - 1]);
  return {
    done: !!complete,
    share: complete ? 1 : shown.share,
    shown: shown.workout,
    ...(daily && { total: counted.at(-1)?.goal.type === 'seconds' ? amount / 1000 : amount }),
    sets: daily ? counted : (grouped.get(shown.workout.id) ?? []),
  };
}

/**
 * History through today (or finish/leave), including missed stretches; numbers reset after a miss.
 * The last day remains active until midnight; before joining the current day number is zero.
 */
export function runCalendar(input: ProgressInput, today: Day): { days: RunDay[]; state: RunState } {
  const { run, version } = input;
  const workoutsByDay = new Map<Day, Workout[]>();
  for (const workout of input.workouts) {
    const kept = workoutsByDay.get(workout.day);
    if (kept) kept.push(workout);
    else workoutsByDay.set(workout.day, [workout]);
  }
  const left = run.endReason === 'left' && run.endedOn !== null && run.endedOn <= today;
  const until = left && run.endedOn !== null ? run.endedOn : today;
  const days: RunDay[] = [];
  let from = run.startedOn;
  let number = 0;
  let finished = false;

  for (let day = run.startedOn; day <= until; day = addDays(day, 1)) {
    if (number === version.days) {
      finished = true;
      break;
    }
    number += 1;
    const result = resultOn({ ...input, workouts: workoutsByDay.get(day) ?? [] }, day);
    if (isRestDay(version, number)) result.rest = true;
    days.push({ day, number, from, result });
    // Only a closed calendar day can be missed. A leave freezes the run on its final day.
    if (day < until && version.restartOnMiss && !result.done && !result.rest) {
      from = addDays(day, 1);
      number = 0;
    }
  }
  return {
    days,
    state: { state: finished ? 'finished' : left ? 'left' : 'active', day: number, from },
  };
}
