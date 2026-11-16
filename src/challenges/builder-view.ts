import { EXERCISES, orientation, type ExerciseId, type Placement } from '@/exercises/registry';
import { sessionOn, type Challenge, type Ladder, type Part } from '@/workout/plan/plan';
import { rungCount } from '@/workout/plan/resolve';
import { firstTrainingDay } from '@/workout/plan/schedule';

type ViewDraft = Pick<Challenge, 'parts' | 'days' | 'schedule'>;

export const SHAPE_LABEL: Record<Ladder['shape'], string> = {
  up: 'UP',
  updown: 'UP & DOWN',
  down: 'DOWN',
};
export type RibbonItem =
  | { kind: 'set'; at: { part: number; step: number }; round: number; exercise: ExerciseId }
  | { kind: 'rest' }
  | { kind: 'move' };
const repeats = (part: Part) => (part.ladder ? rungCount(part.ladder) : part.rounds);
const blockOffset = (d: ViewDraft, p: number) =>
  d.parts.slice(0, p).reduce((n, part) => n + (part.ladder ? rungCount(part.ladder) : 1), 0);

/** Authored coordinates survive expansion. Rounds/rungs are 1-based, like the workout runner. */
export function ribbon(d: ViewDraft): readonly RibbonItem[] {
  const result: RibbonItem[] = [];
  let placement: Placement | undefined;
  d.parts.forEach((part, p) => {
    for (let round = 1; round <= repeats(part); round++) {
      part.steps.forEach((row, step) => {
        if (row.exercise === 'rest') {
          result.push({ kind: 'rest' });
          return;
        }
        const next = EXERCISES[row.exercise].placement;
        if (placement !== undefined && placement !== next) result.push({ kind: 'move' });
        result.push({ kind: 'set', at: { part: p, step }, round, exercise: row.exercise });
        placement = next;
      });
    }
  });
  if (result.at(-1)?.kind === 'rest') result.pop();
  return result;
}

/** Recovery-only parts in imported prescriptions keep the preceding exercise's placement. */
export function partPlacement(d: ViewDraft, p: number): Placement | 'moves' {
  if (!Number.isInteger(p) || !d.parts[p]) throw new RangeError('part is outside the challenge');
  const placements = new Set(
    d.parts[p].steps.flatMap((row) =>
      row.exercise === 'rest' ? [] : [EXERCISES[row.exercise].placement],
    ),
  );
  if (placements.size > 1) return 'moves';
  const placement = placements.values().next().value;
  if (placement !== undefined) return placement;
  const previous = d.parts
    .slice(0, p)
    .flatMap((part) => part.steps)
    .findLast((row) => row.exercise !== 'rest');
  if (previous) return EXERCISES[previous.exercise].placement;
  throw new Error('a workout must start with an exercise');
}

/** How a part's phone stands, after "PHONE": SIDEWAYS, UPRIGHT, or MOVES EVERY ROUND (RUNG in a ladder). */
export function phoneWay(d: ViewDraft, p: number): string {
  const placement = partPlacement(d, p);
  if (placement === 'moves') return `MOVES EVERY ${d.parts[p].ladder ? 'RUNG' : 'ROUND'}`;
  return orientation(placement) === 'landscape' ? 'SIDEWAYS' : 'UPRIGHT';
}

export function summary(d: ViewDraft): { sets: number; moves: number } {
  return ribbon(d).reduce(
    (sum, item) => ({
      sets: sum.sets + (item.kind === 'set' ? 1 : 0),
      moves: sum.moves + (item.kind === 'move' ? 1 : 0),
    }),
    { sets: 0, moves: 0 },
  );
}

/** Exercise rows × rungs on the first training day. Imported fixed Max rows remain Max. */
export function ladderTable(d: ViewDraft, p: number): readonly (readonly (number | 'max')[])[] {
  const part = d.parts[p];
  if (!part?.ladder) return [];
  const blocks = sessionOn(d, firstTrainingDay(d)).slice(
    blockOffset(d, p),
    blockOffset(d, p) + rungCount(part.ladder),
  );
  return part.steps.flatMap((row, s) =>
    row.exercise === 'rest'
      ? []
      : [
          blocks.map((block) => {
            const goal = block.steps[s].goal;
            return goal.type === 'max' ? 'max' : goal.n;
          }),
        ],
  );
}

/** One bar per calendar day; climbing rows show their first displayed rung on each training day. */
export function growthBars(
  d: ViewDraft,
  at: { part: number; step: number },
): readonly (number | 'rest' | 'max')[] {
  const row = d.parts[at.part]?.steps[at.step];
  if (!row || row.exercise === 'rest') return [];
  const block = blockOffset(d, at.part);
  return Array.from({ length: d.days }, (_, i) => {
    if (d.schedule?.[i] === 'rest') return 'rest';
    const goal = sessionOn(d, i + 1)[block].steps[at.step].goal;
    return goal.type === 'max' ? 'max' : goal.n;
  });
}

/** The run day a growing goal reaches its last number: the last training day, or the one before a test. */
export function climbEnd(d: Pick<Challenge, 'days' | 'schedule'>, test: boolean): number {
  const training = Array.from({ length: d.days }, (_, i) => i + 1).filter(
    (day) => d.schedule?.[day - 1] !== 'rest',
  );
  return training.at(test ? -2 : -1) ?? d.days;
}
