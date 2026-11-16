import type { ExerciseId } from '@/exercises/registry';
import { expand } from '@/workout/plan/plan';
import { setShare } from '@/workout/plan/results';
import type { Unavailable, Yours } from './library-view';
import { planView, trackedSets } from './plan-view';
import { todayState, todayWord } from './run-view';

export type TodayRow = {
  runId: string;
  challengeId: string;
  name: string;
  /** Each exercise once, in the order you first do it (planView(...).exercises), on today's try's version like `sets`. */
  exercises: readonly ExerciseId[];
  day: number;
  days: number;
  /** started = a try today short of done; due = no try yet; done; rest = a scheduled rest day. */
  state: ReturnType<typeof todayState>;
  /** todayWord(run). */
  status: string;
  /**
   * Today's exercise sets in session order, each as setShare(goal, amount) in 0..1: amber fill per set in
   * the UI. Read against today's session (a growing goal at today's number) on the version today's shown
   * try was done on, else the run's version with zeros. A daily total is one set filled by the day's total.
   * [] on a rest day.
   */
  sets: readonly number[];
};

export type TodayPlan = {
  /** started, then due, then done, then rest; yourRuns' order kept within each group. */
  rows: readonly TodayRow[];
  /** Rows started or due. */
  left: number;
  /** Rows that aren't a rest day. */
  counted: number;
  /**
   * What tomorrow holds: every run that still has a day tomorrow (day < days) that isn't a scheduled rest
   * day tomorrow. `exercises` each once in row order; `sets` the sum of their exercise set counts on the
   * run's current version. Null when no run has a day tomorrow.
   */
  tomorrow: { exercises: readonly ExerciseId[]; sets: number } | null;
  /** Runs on a plan from a newer app: what they ask today is unknown, so the day can't read as clear. */
  outdated: readonly Unavailable[];
};

// A run that didn't change (`yourRuns` keeps its object) keeps its row, so Home renders only the rows that did.
const kept = new WeakMap<Yours, TodayRow>();

/** Today across every run you're in (yourRuns' output); runs needing an app update go to `outdated`. */
export function todayPlan(yours: readonly Yours[]): TodayPlan {
  const order = { started: 0, due: 1, done: 2, rest: 3 };
  const entries = yours
    .flatMap((entry) => {
      if (!entry.challenge) return [];
      const { challenge, run, today } = entry;
      // Today's try keeps the version it was done on (as the challenge page shows it); tomorrow takes the current one.
      const shown = today?.version ?? challenge;
      const state = todayState(run);
      const row: TodayRow = kept.get(entry) ?? {
        runId: entry.runId,
        challengeId: entry.challengeId,
        name: challenge.name,
        exercises: planView(shown).exercises,
        day: run.day,
        days: run.days,
        state,
        status: todayWord(run),
        sets:
          state === 'rest' || !today?.session
            ? []
            : expand(today.session)
                .filter((step) => step.exercise !== 'rest')
                .map(({ goal }, i) => setShare(goal, today.done[i] ?? 0)),
      };
      kept.set(entry, row);
      return [{ row, run, challenge }];
    })
    .sort((a, b) => order[a.row.state] - order[b.row.state]);
  const rows = entries.map(({ row }) => row);
  const left = rows.filter(({ state }) => state === 'started' || state === 'due').length;
  const following = entries.filter(({ run }) => run.day < run.days);
  const training = following.filter(({ run }) => !run.restDays?.includes(run.day));
  return {
    rows,
    left,
    counted: rows.filter(({ state }) => state !== 'rest').length,
    tomorrow:
      following.length > 0
        ? {
            exercises: [
              ...new Set(training.flatMap(({ challenge }) => planView(challenge).exercises)),
            ],
            sets: training.reduce(
              (sum, { challenge }) => sum + trackedSets(challenge).sets.length,
              0,
            ),
          }
        : null,
    outdated: yours.filter((entry): entry is Unavailable => !entry.challenge),
  };
}
