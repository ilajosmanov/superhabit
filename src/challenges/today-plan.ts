import type { ExerciseId } from '@/exercises/registry';
import { mss } from '@/lib/duration';
import { expand } from '@/workout/plan/plan';
import type { Goal, Session } from '@/workout/plan/prescription';
import { setShare } from '@/workout/plan/results';
import type { Joined, Unavailable, Yours } from './library-view';
import { planView, trackedSets } from './plan-view';
import { todayState, todayWord } from './run-view';

export type TodayRow = {
  runId: string;
  challengeId: string;
  arenaId: string | null;
  name: string;
  origin: Joined['origin'];
  exercises: readonly ExerciseId[];
  day: number;
  days: number;
  state: ReturnType<typeof todayState>;
  status: string;
  bars: readonly number[];
  task: string;
};

export const rowHref = ({ arenaId, challengeId, runId }: TodayRow) =>
  arenaId
    ? ({ pathname: '/arena/[id]', params: { id: arenaId } } as const)
    : ({ pathname: '/challenge/[id]', params: { id: challengeId, run: runId } } as const);

export const listed = (names: readonly string[]) =>
  names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;

const goalWords = (goal: Goal) =>
  goal.type === 'reps'
    ? `${goal.n} ${goal.n === 1 ? 'rep' : 'reps'}`
    : goal.type === 'seconds'
      ? goal.n < 60
        ? `${goal.n} sec hold`
        : goal.n % 60 === 0
          ? `${goal.n / 60} min hold`
          : `${mss(goal.n)} hold`
      : 'Max';

export function taskOf(session: Session): string {
  const sets = expand(session).filter((step) => step.exercise !== 'rest');
  const [first] = sets;
  if (!first) return '';
  if (sets.length === 1) return goalWords(first.goal);
  const words = goalWords(first.goal);
  if (sets.every((step) => step.exercise === first.exercise && goalWords(step.goal) === words))
    return `${sets.length} × ${words}`;
  const [block] = session;
  if (session.length === 1 && block.rounds > 1) return `${block.rounds} rounds`;
  return `${sets.length} sets`;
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
        arenaId: entry.arenaId,
        name: challenge.name,
        origin: entry.origin,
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
  const following = entries.filter(({ run }) => run.day < run.days && (run.startsIn ?? 1) === 1);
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

export const homeShows = ({ rows, left, outdated, tomorrow }: TodayPlan) =>
  outdated.length > 0
    ? 'today'
    : rows.length === 0
      ? tomorrow
        ? 'tomorrow'
        : 'nothing'
      : left === 0
        ? 'done'
        : 'today';
