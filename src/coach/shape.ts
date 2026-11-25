import { atLimit, held } from './held';
import type { History } from './history';
import { levelOf, TOP_LEVEL } from './levels';
import type { Month } from './month';
import type { Tone } from './month-view';
import { EXERCISES, type ExerciseId } from '@/exercises/registry';

type Unit = 'reps' | 'seconds';
type HistoryMonth = History['months'][number];

export type Spoke = {
  exercise: ExerciseId;
  now: number | null;
  was: number;
  value: string;
  tone: Tone;
  spoken: string;
};

export type Untrained = 'centre' | 'skip';

export const MIN_SPOKES = 3;

const HUB = 0.12;

const shortly = (unit: Unit, n: number) => (unit === 'seconds' ? `${n}s` : String(n));
const toneOf = (now: number, before: number | null): Tone =>
  before === null || now > before ? 'up' : now < before ? 'down' : 'same';
const nameOf = (exercise: ExerciseId) => EXERCISES[exercise].name;

const notTrained = (exercise: ExerciseId, was: number, spokenWas: string): Spoke => ({
  exercise,
  now: null,
  was,
  value: 'NOT TRAINED',
  tone: 'same',
  spoken: `${nameOf(exercise)} not trained, was ${spokenWas}`,
});

export const monthSpokes = (month: Month): Spoke[] =>
  month.exercises.flatMap((numbers): Spoke[] => {
    const { exercise, unit, best, bestBefore } = numbers;
    const was = bestBefore === null ? 0 : levelOf(exercise, bestBefore);
    if (best === null)
      return bestBefore === null ? [] : [notTrained(exercise, was, `level ${Math.round(was)}`)];
    const mark = held(best, bestBefore, atLimit(numbers));
    const now = levelOf(exercise, mark);
    return [
      {
        exercise,
        now,
        was,
        value: shortly(unit, mark),
        tone: toneOf(mark, bestBefore),
        spoken: `${nameOf(exercise)} level ${Math.round(now)}, was ${Math.round(was)}`,
      },
    ];
  });

const secondsOf = (unit: Unit) => (unit === 'seconds' ? ' seconds' : '');

export const historySpokes = (now: HistoryMonth, then: HistoryMonth | undefined): Spoke[] => [
  ...now.exercises.flatMap(({ exercise, unit, best }) => {
    if (best === 0) return [];
    const before = then?.exercises.find((one) => one.exercise === exercise)?.best || null;
    const seconds = secondsOf(unit);
    return [
      {
        exercise,
        now: levelOf(exercise, best),
        was: before === null ? 0 : levelOf(exercise, before),
        value:
          before === null ? `NEW · ${shortly(unit, best)}` : `${before} → ${shortly(unit, best)}`,
        tone: toneOf(best, before),
        spoken:
          before === null
            ? `${nameOf(exercise)} new, now ${best}${seconds}`
            : `${nameOf(exercise)} from ${before} to ${best}${seconds}`,
      },
    ];
  }),
  ...(then?.exercises ?? []).flatMap(({ exercise, unit, best }) =>
    best === 0 || now.exercises.some((one) => one.exercise === exercise && one.best > 0)
      ? []
      : [notTrained(exercise, levelOf(exercise, best), `${best}${secondsOf(unit)}`)],
  ),
];

const f = (n: number) => n.toFixed(1);

export function radar(
  spokes: readonly { now: number | null; was: number }[],
  { width, height, radius }: { width: number; height: number; radius: number },
  untrained: Untrained = 'skip',
) {
  const cx = width / 2;
  const cy = height / 2 - 4;
  const at = (i: number, r: number): [number, number] => {
    const angle = -Math.PI / 2 + (i * 2 * Math.PI) / spokes.length;
    return [cx + r * Math.cos(angle), cy + r * Math.sin(angle)];
  };
  const reach = (level: number) =>
    radius * (HUB + ((1 - HUB) * Math.min(level, TOP_LEVEL)) / TOP_LEVEL);
  const line = (points: readonly (readonly number[])[]) =>
    points.map((point) => point.map(f).join(',')).join(' ');
  const dots = spokes.flatMap(({ now }, i) => (now === null ? [] : [at(i, reach(now))]));
  const now = spokes.flatMap(({ now: level }, i) =>
    level !== null ? [at(i, reach(level))] : untrained === 'centre' ? [[cx, cy]] : [],
  );
  return {
    rings: Array.from({ length: TOP_LEVEL }, (_, level) => reach(level + 1)),
    spokes: spokes.map((_, i) => [...at(i, reach(0)), ...at(i, radius)] as const),
    now: line(now),
    was: line(spokes.map(({ was }, i) => at(i, reach(was)))),
    dots,
    rim: spokes.map((_, i) => at(i, radius + 32)),
    center: [cx, cy] as const,
  };
}
