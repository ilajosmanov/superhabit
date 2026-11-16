import { isHold } from './hold';
import { ONE_GO } from './one-go';
import { SUGGESTED_CHALLENGES } from './suggested';
import { daysBetween, type Day } from '@/lib/day';
import { capitalise } from '@/lib/text';
import { EXERCISES, type ExerciseId } from '@/exercises/registry';
import {
  defineChallenge,
  validateChallenge,
  MAX_DAYS,
  MAX_GOAL,
  trainingDaysNeeded,
  sessionOn,
  type Challenge,
  type Ladder,
  type Part,
  type PartExercise,
  type PartGoal,
  type Parts,
  type PartStep,
  type ScheduledDay,
} from '@/workout/plan/plan';
import { circuit, exerciseSet, ladderPart, sets } from '@/workout/plan/structures';
import { rungCount } from '@/workout/plan/resolve';
import { firstTrainingDay, trainingDays } from '@/workout/plan/schedule';

export {
  climbEnd,
  growthBars,
  ladderTable,
  partPlacement,
  phoneWay,
  ribbon,
  SHAPE_LABEL,
  summary,
} from './builder-view';

/** Slider stops; a stop beyond the maximum selects Max. Typed goals may go past these ranges. */
export const RANGE = {
  reps: { min: 5, max: 150, step: 5 },
  seconds: { min: 10, max: 300, step: 10 },
} as const;
export const DAY_CHOICES = [7, 14, 21, 30] as const;
export const unitOf = (exercise: ExerciseId) => (isHold(exercise) ? 'seconds' : 'reps');

export type Draft = {
  name: string | null;
  days: number;
  restartOnMiss: boolean;
  dailyTotal: boolean;
  parts: Parts;
  schedule?: readonly ScheduledDay[];
  /** Draft-only weekly pattern, indexed from run day 1. Survives calendars shorter than a week. */
  week?: readonly ScheduledDay[];
};
export type Shape = 'one' | 'sets' | 'circuit' | 'ladder' | 'buildup';
export type At = { part: number; step: number };
export type Seam = { part: number; index: number };
export type Weekday = 0 | 1 | 2 | 3 | 4 | 5 | 6;

const tuple = <T>([first, ...rest]: readonly T[]): [T, ...T[]] | null =>
  first === undefined ? null : [first, ...rest];
const defaultGoal = (exercise: ExerciseId): PartGoal => ({
  type: unitOf(exercise),
  n: unitOf(exercise) === 'seconds' ? 60 : 20,
});
const defaultStep = (exercise: ExerciseId) => (isHold(exercise) ? 10 : 1);
const formula = (exercise: ExerciseId): PartGoal => ({
  type: 'rung',
  step: defaultStep(exercise),
});
const rowAt = (d: Draft, at: At) => d.parts[at.part]?.steps[at.step];
const validSeam = (d: Draft, seam: Seam) =>
  Number.isInteger(seam.part) &&
  Number.isInteger(seam.index) &&
  seam.index >= 0 &&
  seam.index <= (d.parts[seam.part]?.steps.length ?? -1);

function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.entries(value)
      .filter(([, v]) => v !== undefined)
      .sort(([x], [y]) => x.localeCompare(y))
      .map(([k, v]) => `${JSON.stringify(k)}:${canonical(v)}`)
      .join(',')}}`;
  }
  return JSON.stringify(value);
}

const accept = (d: Draft, next: Draft): Draft =>
  canonical(d) === canonical(next) || validateChallenge(next).length !== 0 ? d : next;

/** The exercises in order, named: "Plank", "Plank & squats", "Plank, squats & sit-ups", then "& 2 more". */
export function autoName(d: Draft): string {
  const names = [
    ...new Set(
      d.parts.flatMap((p) => p.steps.flatMap((s) => (s.exercise === 'rest' ? [] : [s.exercise]))),
    ),
  ].map((e, i) => (i === 0 ? capitalise(EXERCISES[e].name) : EXERCISES[e].name));
  if (names.length === 0) throw new Error('a challenge needs an exercise');
  if (names.length > 3) return `${names.slice(0, 2).join(', ')} & ${names.length - 2} more`;
  return names.length === 1 ? names[0] : `${names.slice(0, -1).join(', ')} & ${names.at(-1)}`;
}

/** The most exercises a new circuit starts with. */
export const CIRCUIT_MAX = 6;
/**
 * A link's `exercises` for a shape: comma-separated ids we offer, 2 to CIRCUIT_MAX for a circuit and exactly
 * one otherwise. Anything else (a repeated parameter arrives as an array) is null.
 */
export function pickedFor(
  shape: Shape,
  param: unknown,
): readonly [ExerciseId, ...ExerciseId[]] | null {
  if (typeof param !== 'string') return null;
  const ids = param.split(',');
  const [first, ...more] = ids.flatMap((id) => ONE_GO.filter((e) => e === id));
  if (!first || more.length + 1 !== ids.length) return null;
  const count = ids.length;
  return (shape === 'circuit' ? count >= 2 && count <= CIRCUIT_MAX : count === 1)
    ? [first, ...more]
    : null;
}

/** A shape filled with the exercises you picked: the first for one-exercise shapes, all of them in a circuit. */
export function fromShape(
  shape: Shape,
  [first, ...more]: readonly [ExerciseId, ...ExerciseId[]] = shape === 'circuit'
    ? ['pushup', 'squat', 'situp']
    : ['pushup'],
): Draft {
  const step = (e: ExerciseId) => exerciseSet(e, isHold(e) ? 60 : 20);
  const exercise = step(first);
  const parts: Parts =
    shape === 'sets'
      ? sets({ exercise, rounds: 5, restBetweenSets: 30 })
      : shape === 'circuit'
        ? circuit({
            exercises: [exercise, ...more.map(step)],
            rounds: 3,
            restBetweenRounds: 30,
          })
        : shape === 'ladder'
          ? ladderPart({
              shape: 'updown',
              top: 4,
              exercises: [{ exercise: first, goal: formula(first) }],
              restBetweenRungs: 30,
            })
          : [
              {
                rounds: 1,
                steps: [
                  shape === 'buildup'
                    ? {
                        exercise: first,
                        goal: isHold(first)
                          ? { type: 'seconds', n: 20, last: 90 }
                          : { type: 'reps', n: 10, last: 50 },
                      }
                    : exercise,
                ],
              },
            ];
  return {
    name: null,
    days: shape === 'buildup' ? 30 : 21,
    restartOnMiss: false,
    dailyTotal: false,
    parts,
  };
}

export const fromChallenge = (c: Challenge): Draft =>
  c.schedule && !c.schedule.includes('rest') ? withSchedule(c, c.schedule, weekOf(c)) : { ...c };
export const toChallenge = (d: Draft): Challenge =>
  defineChallenge({
    name: d.name ?? autoName(d),
    days: d.days,
    restartOnMiss: d.restartOnMiss,
    dailyTotal: d.dailyTotal,
    parts: d.parts,
    ...(d.schedule && { schedule: d.schedule }),
  });

/**
 * What the free limit counts: more than one exercise (rests aside), more than one part, or a ladder. One
 * exercise with rests between its sets is never complex, growing (a build-up) or not.
 */
export const isComplex = ([part, ...more]: Parts) =>
  more.length > 0 ||
  part.ladder !== undefined ||
  new Set(part.steps.flatMap(({ exercise }) => (exercise === 'rest' ? [] : [exercise]))).size > 1;

/** Complex challenges a free account may have at a time; paid has no limit. */
export const FREE_COMPLEX_CHALLENGES = 2;

/** Each part's exercises in order (rests aside) and whether it's a ladder: what tuning one of ours keeps. */
const layoutOf = (parts: Parts) =>
  parts
    .map(
      ({ ladder, steps }) =>
        `${ladder ? 'ladder' : 'sets'}:${steps.flatMap(({ exercise }) => (exercise === 'rest' ? [] : [exercise])).join()}`,
    )
    .join('|');
const OURS_LAYOUTS = new Set(
  SUGGESTED_CHALLENGES.map(({ challenge }) => layoutOf(challenge.parts)),
);

/**
 * Laid out like one of ours (complex): a template, paid or not, so its exercises, their order, its parts
 * and ladders stay; only how hard it is changes.
 */
export const isOurs = (parts: Parts) => isComplex(parts) && OURS_LAYOUTS.has(layoutOf(parts));

/** What the free limit counts: complex, and not one of ours. */
export const countsToLimit = (parts: Parts) => isComplex(parts) && !isOurs(parts);

/** `parts` would be one complex challenge too many: `taken` counts your others, null when there's no limit. */
export const overFreeLimit = (taken: number | null, parts: Parts) =>
  taken !== null && taken >= FREE_COMPLEX_CHALLENGES && countsToLimit(parts);

/** Compare authored meaning, ignoring object key order and an explicit all-training calendar. */
export function sameAs(d: Draft, c: Challenge): boolean {
  const a = toChallenge(d);
  return (
    a.name === c.name &&
    a.days === c.days &&
    a.restartOnMiss === c.restartOnMiss &&
    a.dailyTotal === c.dailyTotal &&
    canonical(a.parts) === canonical(c.parts) &&
    Array.from({ length: a.days }, (_, i) => a.schedule?.[i] ?? 'training').every(
      (day, i) => day === (c.schedule?.[i] ?? 'training'),
    )
  );
}

function withSteps(part: Part, steps: readonly PartStep[]): Part | null {
  const nonempty = tuple(steps);
  return nonempty ? { ...part, steps: nonempty } : null;
}

/** Structural edits leave split-across-the-day mode when the workout no longer fits it. */
function withParts(d: Draft, parts: readonly Part[]): Draft {
  const nonempty = tuple(parts);
  if (!nonempty) return d;
  const next = { ...d, parts: nonempty };
  return accept(d, { ...next, dailyTotal: d.dailyTotal && dailyTotalAllowed(next) });
}

function editPart(d: Draft, p: number, edit: (part: Part) => Part | null): Draft {
  const part = d.parts[p];
  if (!part) return d;
  const next = edit(part);
  return next
    ? withParts(
        d,
        d.parts.map((part, i) => (i === p ? next : part)),
      )
    : d;
}

function editRow(d: Draft, at: At, edit: (row: PartExercise) => PartExercise): Draft {
  const row = rowAt(d, at);
  if (!row || row.exercise === 'rest') return d;
  const next = edit(row);
  if (
    next === row ||
    (next.exercise === row.exercise && next.test === row.test && sameGoal(next.goal, row.goal))
  )
    return d;
  // Goal edits preserve daily-total mode; incompatible edits are refused rather than switching it off.
  const result = editPart(d, at.part, (part) =>
    withSteps(
      part,
      part.steps.map((step, i) => (i === at.step ? next : step)),
    ),
  );
  return d.dailyTotal && !result.dailyTotal ? d : result;
}

function sameGoal(a: PartGoal, b: PartGoal): boolean {
  if (a.type !== b.type) return false;
  if (a.type === 'max') return true;
  if ('step' in a) return 'step' in b && a.step === b.step;
  return 'n' in b && a.n === b.n && a.last === b.last;
}

function insert(d: Draft, seam: Seam, row: PartStep): Draft {
  if (!validSeam(d, seam)) return d;
  return editPart(d, seam.part, (part) =>
    withSteps(part, [...part.steps.slice(0, seam.index), row, ...part.steps.slice(seam.index)]),
  );
}

export function addExercise(d: Draft, seam: Seam, exercise: ExerciseId): Draft {
  return insert(d, seam, {
    exercise,
    goal: d.parts[seam.part]?.ladder ? formula(exercise) : defaultGoal(exercise),
  });
}
export const restAllowed = (d: Draft, seam: Seam): boolean =>
  insert(d, seam, { exercise: 'rest', goal: { type: 'seconds', n: 30 } }) !== d;
export const addRest = (d: Draft, seam: Seam, seconds: number): Draft =>
  insert(d, seam, { exercise: 'rest', goal: { type: 'seconds', n: seconds } });

/** Spine rests stay in place; zero is only a removal command in setRoundRest. */
export function setRest(d: Draft, at: At, seconds: number): Draft {
  if (rowAt(d, at)?.exercise !== 'rest') return d;
  return editPart(d, at.part, (part) =>
    withSteps(
      part,
      part.steps.map((row, i) =>
        i === at.step ? { exercise: 'rest', goal: { type: 'seconds', n: seconds } } : row,
      ),
    ),
  );
}

/** Zero also represents an imported open-ended rest, which has no timed duration. */
export function roundRest(d: Draft, p: number): number {
  const last = d.parts[p]?.steps.at(-1);
  return last?.exercise === 'rest' && last.goal.type === 'seconds' ? last.goal.n : 0;
}

export function setRoundRest(d: Draft, p: number, seconds: number): Draft {
  const part = d.parts[p];
  if (!part) return d;
  const at = { part: p, step: part.steps.length - 1 };
  if (part.steps[at.step].exercise === 'rest')
    return seconds === 0 ? remove(d, at) : setRest(d, at, seconds);
  return seconds === 0 ? d : addRest(d, { part: p, index: part.steps.length }, seconds);
}

/** Both halves retain rounds/ladder; repeated halves share the closing rest. Invalid joins are refused. */
export function splitAt(d: Draft, seam: Seam): Draft {
  if (!validSeam(d, seam)) return d;
  const part = d.parts[seam.part];
  const closing = part.steps.at(-1);
  const head = part.steps.slice(0, seam.index);
  // A rest just before the seam already closes the left half's rounds.
  const copied =
    (part.ladder || part.rounds > 1) &&
    closing?.exercise === 'rest' &&
    head.at(-1)?.exercise !== 'rest';
  const left = withSteps(part, [...head, ...(copied ? [closing] : [])]);
  const right = withSteps(part, part.steps.slice(seam.index));
  if (!left || !right || ![left, right].every((p) => p.steps.some((s) => s.exercise !== 'rest')))
    return d;
  return withParts(d, [
    ...d.parts.slice(0, seam.part),
    left,
    right,
    ...d.parts.slice(seam.part + 1),
  ]);
}

/** A new last part shaped like a welcome card (design 25a), with its exercises. */
export const addPart = (
  d: Draft,
  shape: Shape,
  exercises: readonly [ExerciseId, ...ExerciseId[]],
): Draft => withParts(d, [...d.parts, ...fromShape(shape, exercises).parts]);
export function canRemove(d: Draft, at: At): boolean {
  const row = rowAt(d, at);
  return (
    !!row &&
    (row.exercise === 'rest' ||
      d.parts.reduce((n, part) => n + part.steps.filter((s) => s.exercise !== 'rest').length, 0) >
        1)
  );
}

/** Removing a row/part can strand recovery. Keep only rests with exercise on both runnable sides. */
function cleanRests(parts: readonly Part[]): Part[] {
  let previousRest = true;
  return parts.flatMap((part, p) => {
    const repeats = part.ladder || part.rounds > 1;
    const steps = part.steps.filter((row, i) => {
      const rest = row.exercise === 'rest';
      const invalid =
        rest &&
        (previousRest ||
          part.steps[i + 1]?.exercise === 'rest' ||
          (i === 0 && repeats && part.steps.at(-1)?.exercise === 'rest') ||
          (p === parts.length - 1 && !repeats && i === part.steps.length - 1));
      if (!invalid) previousRest = rest;
      return !invalid;
    });
    const result = withSteps(part, steps);
    return result ? [result] : [];
  });
}

export function remove(d: Draft, at: At): Draft {
  if (!canRemove(d, at)) return d;
  const parts = d.parts.flatMap((part, p) => {
    if (p !== at.part) return [part];
    const steps = part.steps.filter((_, i) => i !== at.step);
    const next = steps.some((s) => s.exercise !== 'rest') && withSteps(part, steps);
    return next ? [next] : [];
  });
  return withParts(d, cleanRests(parts));
}

export function canRemovePart(d: Draft, p: number): boolean {
  return Number.isInteger(p) && !!d.parts[p] && d.parts.length > 1;
}

export function removePart(d: Draft, p: number): Draft {
  if (!canRemovePart(d, p)) return d;
  return withParts(d, cleanRests(d.parts.filter((_, i) => i !== p)));
}

/** A row's new exercise keeps its number when the unit matches; in a ladder, a fixed hold swapped for reps climbs. */
export const swap = (d: Draft, at: At, exercise: ExerciseId): Draft =>
  editRow(d, at, (row) => ({
    ...row,
    exercise,
    goal:
      unitOf(row.exercise) === unitOf(exercise) || row.goal.type === 'max'
        ? row.goal
        : row.goal.type === 'rung' || row.goal.type === 'opposite'
          ? { type: row.goal.type, step: defaultStep(exercise) }
          : d.parts[at.part]?.ladder
            ? formula(exercise)
            : defaultGoal(exercise),
  }));
export const setGoal = (d: Draft, at: At, goal: PartGoal): Draft =>
  editRow(d, at, ({ test, ...row }) => ({
    ...row,
    goal,
    ...(test && goal.type !== 'max' && { test }),
  }));
export const setGrowth = (d: Draft, at: At, last: number | null): Draft =>
  editRow(d, at, (row) => {
    if (row.goal.type !== 'reps' && row.goal.type !== 'seconds') return row;
    const goal = { type: row.goal.type, n: row.goal.n, ...(last !== null && { last }) };
    return { ...row, goal };
  });
/** Growing on: from the row's number (the exercise's default when it has none) to twice it by the end. */
export function setGrowing(d: Draft, at: At, on: boolean): Draft {
  const row = rowAt(d, at);
  if (!row || row.exercise === 'rest') return d;
  if (!on) return setGrowth(d, at, null);
  const goal =
    row.goal.type === 'reps' || row.goal.type === 'seconds' ? row.goal : defaultGoal(row.exercise);
  if (goal.type !== 'reps' && goal.type !== 'seconds') return d;
  return setGrowth(
    setGoal(d, at, { type: goal.type, n: goal.n }),
    at,
    Math.min(goal.n * 2, MAX_GOAL),
  );
}

const grows = (row: PartStep) =>
  row.exercise !== 'rest' &&
  (row.goal.type === 'reps' || row.goal.type === 'seconds') &&
  row.goal.last !== undefined;
/** Whether the plan has the training days a build-up needs (the welcome card's, without a test). */
export const buildUpFits = (d: Draft) => trainingDays(d) >= trainingDaysNeeded(true, false);
/** A part builds up when any of its exercises grows over the days. */
export const partGrows = (d: Draft, p: number) => d.parts[p]?.steps.some(grows) ?? false;
/** Build up offered for a part: same rounds (ladders don't grow yet), every exercise able to grow. */
export function canBuildUp(d: Draft, p: number): boolean {
  const part = d.parts[p];
  return (
    !!part &&
    !part.ladder &&
    part.steps.every((row, step) => row.exercise === 'rest' || canGrow(d, { part: p, step }))
  );
}
/** Build up on grows every exercise of the part that doesn't yet; off stops them all. */
export function setBuildUp(d: Draft, p: number, on: boolean): Draft {
  const part = d.parts[p];
  if (!part || (on && !canBuildUp(d, p))) return d;
  return part.steps.reduce(
    (next, row, step) =>
      row.exercise !== 'rest' && grows(row) !== on ? setGrowing(next, { part: p, step }, on) : next,
    d,
  );
}

/** Whether the row may grow, or take a last-day test: the plan has the training days validation asks for. */
export function canGrow(d: Draft, at: At): boolean {
  const row = rowAt(d, at);
  return (
    !!row &&
    row.exercise !== 'rest' &&
    // A ladder is the same every day.
    !d.parts[at.part]?.ladder &&
    trainingDays(d) >= trainingDaysNeeded(true, row.test === true)
  );
}
export function canTest(d: Draft, at: At): boolean {
  const row = rowAt(d, at);
  if (!row || row.exercise === 'rest') return false;
  const grows =
    (row.goal.type === 'reps' || row.goal.type === 'seconds') && row.goal.last !== undefined;
  return trainingDays(d) >= trainingDaysNeeded(grows, true);
}

/** One end of a growing goal. No taper: day 1 raised past the end carries the end; an end below day 1 is refused. */
export function setGrowthEnd(d: Draft, at: At, end: 'from' | 'to', amount: number): Draft {
  const row = rowAt(d, at);
  if (!row || row.exercise === 'rest') return d;
  const goal = row.goal;
  if ((goal.type !== 'reps' && goal.type !== 'seconds') || goal.last === undefined) return d;
  return setGoal(
    d,
    at,
    end === 'from'
      ? { type: goal.type, n: amount, last: Math.max(goal.last, amount) }
      : { type: goal.type, n: goal.n, last: amount },
  );
}

/** How a ladder row follows the rungs: times a step (its own, else the exercise's), or a fixed number. */
export function setFollow(d: Draft, at: At, follow: 'rung' | 'opposite' | 'fixed'): Draft {
  const row = rowAt(d, at);
  if (!row || row.exercise === 'rest') return d;
  const step =
    row.goal.type === 'rung' || row.goal.type === 'opposite'
      ? row.goal.step
      : defaultStep(row.exercise);
  return setGoal(d, at, follow === 'fixed' ? defaultGoal(row.exercise) : { type: follow, step });
}
export const setTest = (d: Draft, at: At, on: boolean): Draft =>
  editRow(d, at, ({ test: _test, ...row }) => ({ ...row, ...(on && { test: true }) }));

export function dailyTotalAllowed(d: Draft): boolean {
  const part = d.parts[0];
  const row = part.steps[0];
  return (
    d.parts.length === 1 &&
    part.rounds === 1 &&
    part.steps.length === 1 &&
    row.exercise !== 'rest' &&
    !row.test &&
    row.goal.type !== 'max'
  );
}
export const setDailyTotal = (d: Draft, on: boolean): Draft =>
  on && !dailyTotalAllowed(d) ? d : accept(d, { ...d, dailyTotal: on });

export function setRounds(d: Draft, p: number, n: number): Draft {
  if (!Number.isInteger(n) || n < 1 || !d.parts[p] || d.parts[p].ladder) return d;
  return withParts(
    d,
    cleanRests(d.parts.map((part, i) => (i === p ? { steps: part.steps, rounds: n } : part))),
  );
}

/**
 * Entering a ladder turns numeric rows into rung goals: holds ×10, reps use the closest of 1/2/5
 * to n/top (ties choose the smaller step). Keep Max and clear tests. Existing ladder goals stay authored.
 * Leaving freezes its first rung into Same rounds, one per rung.
 */
export function setLadder(d: Draft, p: number, ladder: Ladder | null): Draft {
  if (ladder && (!Number.isInteger(ladder.top) || ladder.top < 2 || ladder.top > 10)) return d;
  const part = d.parts[p];
  if (!part) return d;
  if (!ladder && !part.ladder) return d;
  const resolved = sessionOn(d, firstTrainingDay(d));
  const block = d.parts
    .slice(0, p)
    .reduce((n, part) => n + (part.ladder ? rungCount(part.ladder) : 1), 0);
  const steps = tuple(
    part.steps.map((row, i): PartStep => {
      if (row.exercise === 'rest') return row;
      if (ladder) {
        const { test: _test, ...fixed } = row;
        if (part.ladder || row.goal.type === 'rung' || row.goal.type === 'opposite') return fixed;
        // A ladder has no Max: the exercise's own rung step.
        if (row.goal.type === 'max') return { ...fixed, goal: formula(row.exercise) };
        const target = row.goal.n / ladder.top;
        const step = isHold(row.exercise)
          ? 10
          : [1, 2, 5].reduce((best, n) =>
              Math.abs(n - target) < Math.abs(best - target) ? n : best,
            );
        return { ...fixed, goal: { type: 'rung', step } };
      }
      const goal =
        row.goal.type === 'rung' || row.goal.type === 'opposite'
          ? resolved[block].steps[i].goal
          : row.goal;
      return { ...row, goal };
    }),
  );
  if (!steps) return d;
  // Leaving, the first rung repeats as many times as the top rung, so entering again gives the same top.
  const next: Part = ladder
    ? { ladder, steps }
    : { rounds: part.ladder ? part.ladder.top : 1, steps };
  return withParts(d, cleanRests(d.parts.map((part, i) => (i === p ? next : part))));
}

/** A part becomes a ladder up and down, its top rung its rounds (2 to 10). */
export function enterLadder(d: Draft, p: number): Draft {
  const part = d.parts[p];
  if (!part || part.ladder) return d;
  return setLadder(d, p, { shape: 'updown', top: Math.min(10, Math.max(2, part.rounds)) });
}

/**
 * A ladder back to Same rounds. `before`, the part as it was when it became a ladder, comes back while its
 * exercises are unchanged, so a look at the ladder loses nothing; otherwise setLadder's first rung.
 */
export function leaveLadder(d: Draft, p: number, before?: Part): Draft {
  const part = d.parts[p];
  if (!part?.ladder) return d;
  const moves = (x: Part) =>
    x.steps.flatMap((s) => (s.exercise === 'rest' ? [] : [s.exercise])).join();
  return before && !before.ladder && moves(before) === moves(part)
    ? withParts(
        d,
        d.parts.map((x, i) => (i === p ? before : x)),
      )
    : setLadder(d, p, null);
}

/** Calendars without recovery have the same meaning as an absent schedule. Keep weekly choices. */
function withSchedule(
  d: Draft,
  schedule: readonly ScheduledDay[],
  week: readonly ScheduledDay[],
): Draft {
  const { schedule: _schedule, ...daily } = d;
  return { ...daily, week, ...(schedule.includes('rest') && { schedule }) };
}

const weekOf = (d: Draft): readonly ScheduledDay[] =>
  d.week ?? Array.from({ length: 7 }, (_, i) => d.schedule?.[i] ?? 'training');
export function setDays(d: Draft, days: number): Draft {
  if (days === d.days || !Number.isInteger(days) || days < 1 || days > MAX_DAYS) return d;
  const week = weekOf(d);
  const schedule = Array.from({ length: days }, (_, i) => d.schedule?.[i] ?? week[i % 7]);
  return accept(d, withSchedule({ ...d, days }, schedule, week));
}
/** Monday 0 … Sunday 6. */
export const weekdayOffset = (start: Day) => ((daysBetween('1970-01-05', start) % 7) + 7) % 7;
export function restOnWeekday(d: Draft, weekday: Weekday, start: Day, on: boolean): Draft {
  const offset = weekdayOffset(start);
  const runColumn = (weekday - offset + 7) % 7;
  const currentWeek = weekOf(d);
  const week = currentWeek.map((day, i) => (i === runColumn ? (on ? 'rest' : 'training') : day));
  const schedule = Array.from({ length: d.days }, (_, i) =>
    i % 7 === runColumn ? (on ? 'rest' : 'training') : (d.schedule?.[i] ?? 'training'),
  );
  if (
    week.every((day, i) => day === currentWeek[i]) &&
    schedule.every((day, i) => day === (d.schedule?.[i] ?? 'training'))
  )
    return d;
  return accept(d, withSchedule(d, schedule, week));
}
/** Rest (or train) on one day of the run, `day` counted from 0; the weekly choices stay as they are. */
export function restOnDay(d: Draft, day: number, on: boolean): Draft {
  if (!Number.isInteger(day) || day < 0 || day >= d.days) return d;
  const schedule = Array.from({ length: d.days }, (_, i) =>
    i === day ? (on ? 'rest' : 'training') : (d.schedule?.[i] ?? 'training'),
  );
  return accept(d, withSchedule(d, schedule, weekOf(d)));
}
/** Mixed columns are unchecked. Missing weekdays still reflect choices retained during resizing. */
export function restWeekdays(d: Draft, start: Day): readonly boolean[] {
  const offset = weekdayOffset(start);
  return Array.from({ length: 7 }, (_, weekday) => {
    const column = (weekday - offset + 7) % 7;
    const days = d.schedule?.filter((_, i) => i % 7 === column) ?? [];
    return days.length ? days.every((day) => day === 'rest') : weekOf(d)[column] === 'rest';
  });
}
export const setName = (d: Draft, name: string | null): Draft =>
  d.name === name ? d : { ...d, name };
export const setRestartOnMiss = (d: Draft, on: boolean): Draft =>
  d.restartOnMiss === on ? d : { ...d, restartOnMiss: on };

/** Seam picker order: the offered exercises that keep the phone still come first. */
export function exerciseChoices(d: Draft, seam: Seam): readonly ExerciseId[] {
  if (!validSeam(d, seam)) return ONE_GO;
  const part = d.parts[seam.part];
  const row =
    d.parts
      .slice(0, seam.part + 1)
      .flatMap((p, i) => (i === seam.part ? p.steps.slice(0, seam.index) : p.steps))
      .findLast((s) => s.exercise !== 'rest') ?? part.steps.find((s) => s.exercise !== 'rest');
  if (!row) return ONE_GO;
  const placement = EXERCISES[row.exercise].placement;
  return [
    ...ONE_GO.filter((e) => EXERCISES[e].placement === placement),
    ...ONE_GO.filter((e) => EXERCISES[e].placement !== placement),
  ];
}
