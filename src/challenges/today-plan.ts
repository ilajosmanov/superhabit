import { t } from 'i18next';
import type { ExerciseId } from '@/exercises/registry';
import { mss } from '@/lib/duration';
import { expand } from '@/workout/plan/plan';
import type { Goal, Session } from '@/workout/plan/prescription';
import { setShare } from '@/workout/plan/results';
import type { Unavailable, Yours } from './library-view';
import { planView, trackedSets } from './plan-view';
import { todayState, todayWord } from './run-view';

export type TodayRow = {
  runId: string;
  challengeId: string;
  name: string;
  exercises: readonly ExerciseId[];
  day: number;
  days: number;
  state: ReturnType<typeof todayState>;
  status: string;
  bars: readonly number[];
  task: string;
};

const goalWords = (goal: Goal) =>
  goal.type === 'reps'
    ? t('challenges:task.reps', { count: goal.n })
    : goal.type === 'seconds'
      ? goal.n < 60
        ? t('challenges:task.secHold', { count: goal.n })
        : goal.n % 60 === 0
          ? t('challenges:task.minHold', { count: goal.n / 60 })
          : t('challenges:task.clockHold', { time: mss(goal.n) })
      : t('challenges:task.max');

function taskOf(session: Session): string {
  const sets = expand(session).filter((step) => step.exercise !== 'rest');
  const [first] = sets;
  if (!first) return '';
  if (sets.length === 1) return goalWords(first.goal);
  const words = goalWords(first.goal);
  if (sets.every((step) => step.exercise === first.exercise && goalWords(step.goal) === words))
    return t('challenges:task.times', { count: sets.length, what: words });
  const [block] = session;
  if (session.length === 1 && block.rounds > 1)
    return t('challenges:task.rounds', { count: block.rounds });
  return t('challenges:task.sets', { count: sets.length });
}

const PIECES = 20;

function barsOf(session: Session, done: readonly number[]): number[] {
  const sets = expand(session).filter((step) => step.exercise !== 'rest');
  const [only] = sets;
  if (sets.length !== 1 || only.goal.type !== 'reps')
    return sets.map(({ goal }, i) => setShare(goal, done[i] ?? 0));
  const { n } = only.goal;
  const unit = n <= PIECES ? 1 : Math.ceil(n / PIECES / 5) * 5;
  const got = done[0] ?? 0;
  return Array.from({ length: Math.ceil(n / unit) }, (_, i) => {
    const size = Math.min(unit, n - i * unit);
    return Math.min(1, Math.max(0, (got - i * unit) / size));
  });
}

export type TodayPlan = {
  rows: readonly TodayRow[];
  left: number;
  counted: number;
  tomorrow: { exercises: readonly ExerciseId[]; sets: number } | null;
  outdated: readonly Unavailable[];
};

const kept = new WeakMap<Yours, TodayRow>();

export function todayPlan(yours: readonly Yours[]): TodayPlan {
  const order = { started: 0, due: 1, done: 2, rest: 3 };
  const entries = yours
    .flatMap((entry) => {
      if (!entry.challenge) return [];
      const { challenge, run, today } = entry;
      const shown = today?.version ?? challenge;
      const state = todayState(run);
      if (run.day > 0 && state !== 'rest' && !today?.session)
        throw new Error(`run ${entry.runId} has no session on day ${run.day}`);
      const row: TodayRow = kept.get(entry) ?? {
        runId: entry.runId,
        challengeId: entry.challengeId,
        name: challenge.name,
        exercises: planView(shown).exercises,
        day: run.day,
        days: run.days,
        state,
        status: todayWord(run),
        bars: state === 'rest' || !today?.session ? [] : barsOf(today.session, today.done),
        task: state === 'rest' || !today?.session ? '' : taskOf(today.session),
      };
      kept.set(entry, row);
      return [{ row, run, challenge }];
    })
    .sort((a, b) => order[a.row.state] - order[b.row.state]);
  const rows = entries.filter(({ run }) => run.day > 0).map(({ row }) => row);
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
