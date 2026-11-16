import { describe, expect, it } from 'vite-plus/test';
import {
  climbEnd,
  addExercise,
  addPart,
  addRest,
  autoName,
  buildUpFits,
  canBuildUp,
  canGrow,
  canTest,
  CIRCUIT_MAX,
  canRemove,
  canRemovePart,
  countsToLimit,
  isOurs,
  dailyTotalAllowed,
  enterLadder,
  exerciseChoices,
  fromChallenge,
  fromShape,
  isComplex,
  overFreeLimit,
  pickedFor,
  growthBars,
  leaveLadder,
  ladderTable,
  partGrows,
  partPlacement,
  remove,
  removePart,
  restAllowed,
  restOnWeekday,
  ribbon,
  roundRest,
  sameAs,
  setBuildUp,
  setDailyTotal,
  setDays,
  setGoal,
  setFollow,
  setGrowing,
  setGrowthEnd,
  setGrowth,
  setLadder,
  setName,
  setRestartOnMiss,
  setRest,
  setRoundRest,
  setRounds,
  setTest,
  splitAt,
  summary,
  swap,
  toChallenge,
  type Draft,
  type Shape,
} from './builder';
import { SUGGESTED_CHALLENGES, SUGGESTED_HISTORY } from './suggested';
import { ONE_GO } from './one-go';
import { EXERCISES, type ExerciseId } from '@/exercises/registry';
import { defineChallenge, sessionOn, validateChallenge, type Parts } from '@/workout/plan/plan';

const at = { part: 0, step: 0 };
const draft = (parts: Parts): Draft =>
  fromChallenge(
    defineChallenge({
      name: 'Mine',
      days: 7,
      restartOnMiss: false,
      dailyTotal: false,
      parts,
    }),
  );
const pair = (): Draft =>
  draft([
    {
      rounds: 1,
      steps: [
        { exercise: 'pushup', goal: { type: 'reps', n: 10 } },
        { exercise: 'squat', goal: { type: 'reps', n: 30 } },
      ],
    },
  ]);
const valid = (d: Draft) => expect(validateChallenge(toChallenge(d))).toEqual([]);

describe('part deletion and recovery controls', () => {
  it('deletes whole parts and cleans recovery stranded at the workout edges', () => {
    const d = setRoundRest(
      setRoundRest(addPart(addPart(fromShape('one'), 'one', ['squat']), 'one', ['plank']), 0, 30),
      1,
      20,
    );
    expect(canRemovePart(d, 1)).toBe(true);
    const middle = removePart(d, 1);
    expect(middle.parts.map((p) => p.steps.map((row) => row.exercise))).toEqual([
      ['pushup', 'rest'],
      ['plank'],
    ]);
    expect(roundRest(middle, 0)).toBe(30);
    const last = removePart(d, 2);
    expect(last.parts.map((p) => p.steps.map((row) => row.exercise))).toEqual([
      ['pushup', 'rest'],
      ['squat'],
    ]);
    expect(roundRest(last, 1)).toBe(0);
    const leading = addRest(addPart(fromShape('one'), 'one', ['squat']), { part: 1, index: 0 }, 20);
    const first = removePart(leading, 0);
    expect(first.parts[0].steps).toEqual([{ exercise: 'squat', goal: { type: 'reps', n: 20 } }]);
    for (const next of [middle, last, first]) valid(next);
    expect(d.parts).toHaveLength(3);
    expect(roundRest(d, 1)).toBe(20);
  });

  it('refuses deletion of the only part or invalid indexes', () => {
    const one = fromShape('one');
    expect(canRemovePart(one, 0)).toBe(false);
    expect(removePart(one, 0)).toBe(one);
    const d = addPart(one, 'one', ['squat']);
    for (const p of [-1, 2, 0.5, NaN]) {
      expect(canRemovePart(d, p)).toBe(false);
      expect(removePart(d, p)).toBe(d);
    }
  });

  it.each<Shape>(['sets', 'ladder'])(
    'updates, removes and re-adds closing recovery for %s',
    (shape) => {
      const d = fromShape(shape);
      expect(roundRest(d, 0)).toBe(30);
      const updated = setRoundRest(d, 0, 90);
      expect(roundRest(updated, 0)).toBe(90);
      expect(updated.parts[0].steps).toHaveLength(2);
      expect(updated.parts[0].steps[1]).toEqual({
        exercise: 'rest',
        goal: { type: 'seconds', n: 90 },
      });
      const removed = setRoundRest(updated, 0, 0);
      expect(roundRest(removed, 0)).toBe(0);
      expect(removed.parts[0].steps).toHaveLength(1);
      expect(ribbon(removed).every((item) => item.kind !== 'rest')).toBe(true);
      const added = setRoundRest(removed, 0, 20);
      expect(roundRest(added, 0)).toBe(20);
      expect(ribbon(added).filter((item) => item.kind === 'rest')).toHaveLength(
        shape === 'sets' ? 4 : 6,
      );
      expect(ribbon(added).at(-1)?.kind).toBe('set');
      expect(roundRest(d, 0)).toBe(30);
      for (const next of [updated, removed, added]) valid(next);
    },
  );

  it('changes only the closing rest, preserving recovery between exercise rows', () => {
    const d = setRounds(addRest(pair(), { part: 0, index: 1 }, 10), 0, 2);
    expect(roundRest(d, 0)).toBe(0);
    const added = setRoundRest(d, 0, 60);
    expect(added.parts[0].steps.map((row) => row.goal)).toEqual([
      { type: 'reps', n: 10 },
      { type: 'seconds', n: 10 },
      { type: 'reps', n: 30 },
      { type: 'seconds', n: 60 },
    ]);
    const removed = setRoundRest(added, 0, 0);
    expect(removed.parts[0].steps).toEqual(d.parts[0].steps);
    expect(setRoundRest(d, 0, 0)).toBe(d);
  });

  it('allows recovery before another part but refuses final singleton recovery or adjacent recovery', () => {
    const one = fromShape('one');
    expect(setRoundRest(one, 0, 30)).toBe(one);
    const parts = addPart(one, 'one', ['squat']);
    expect(roundRest(setRoundRest(parts, 0, 60), 0)).toBe(60);
    const boundary = addRest(parts, { part: 1, index: 0 }, 30);
    expect(setRoundRest(boundary, 0, 20)).toBe(boundary);
    const wrap = addRest(setRounds(parts, 1, 2), { part: 1, index: 0 }, 30);
    expect(setRoundRest(wrap, 1, 20)).toBe(wrap);
    for (const seconds of [-1, 1.5, NaN, Infinity]) {
      const d = fromShape('sets');
      expect(setRoundRest(d, 0, seconds)).toBe(d);
      expect(setRoundRest(setRoundRest(d, 0, 0), 0, seconds).parts[0].steps).toHaveLength(1);
    }
    expect(setRoundRest(parts, 99, 30)).toBe(parts);
    expect(roundRest(parts, 99)).toBe(0);
  });

  it('edits a tapped rest without moving it or changing the neighbouring goals', () => {
    const d = addRest(pair(), { part: 0, index: 1 }, 20);
    Object.freeze(d.parts[0].steps[1].goal);
    Object.freeze(d.parts[0].steps[1]);
    Object.freeze(d.parts[0].steps);
    const next = setRest(d, { part: 0, step: 1 }, 45);
    expect(next.parts[0].steps).toEqual([
      { exercise: 'pushup', goal: { type: 'reps', n: 10 } },
      { exercise: 'rest', goal: { type: 'seconds', n: 45 } },
      { exercise: 'squat', goal: { type: 'reps', n: 30 } },
    ]);
    expect(d.parts[0].steps[1].goal).toEqual({ type: 'seconds', n: 20 });
    for (const seconds of [0, -1, 1.5, NaN, Infinity])
      expect(setRest(d, { part: 0, step: 1 }, seconds)).toBe(d);
    const three = addExercise(pair(), { part: 0, index: 2 }, 'plank');
    expect(setRest(three, { part: 0, step: 1 }, 30)).toBe(three);
    expect(setRest(d, { part: 0, step: 99 }, 30)).toBe(d);
    expect(setRest(d, { part: 99, step: 0 }, 30)).toBe(d);
    valid(next);
  });

  it('turns imported open-ended closing rests into timed rests and can remove recovery-only parts', () => {
    const d = draft([
      {
        rounds: 2,
        steps: [
          { exercise: 'pushup', goal: { type: 'reps', n: 10 } },
          { exercise: 'rest', goal: { type: 'max' } },
        ],
      },
    ]);
    expect(roundRest(d, 0)).toBe(0);
    expect(roundRest(setRoundRest(d, 0, 25), 0)).toBe(25);
    expect(setRest(d, { part: 0, step: 1 }, 15).parts[0].steps[1].goal).toEqual({
      type: 'seconds',
      n: 15,
    });
    expect(setRoundRest(d, 0, 0).parts[0].steps).toHaveLength(1);
    const recovery = draft([
      { rounds: 1, steps: [{ exercise: 'pushup', goal: { type: 'reps', n: 10 } }] },
      { rounds: 1, steps: [{ exercise: 'rest', goal: { type: 'seconds', n: 30 } }] },
      { rounds: 1, steps: [{ exercise: 'squat', goal: { type: 'reps', n: 20 } }] },
    ]);
    const removed = setRoundRest(recovery, 1, 0);
    expect(removed.parts).toHaveLength(2);
    expect(ribbon(removed).map((item) => item.kind)).toEqual(['set', 'move', 'set']);
    valid(removed);
  });
});

describe('starting and saving whole challenges', () => {
  const shapes: Shape[] = ['one', 'sets', 'circuit', 'ladder', 'buildup'];
  it("reads a link's picked exercises: offered ids, one per shape, 2 to 6 for a circuit", () => {
    expect(pickedFor('one', 'plank')).toEqual(['plank']);
    expect(pickedFor('circuit', 'pushup,squat')).toEqual(['pushup', 'squat']);
    for (const [shape, param] of [
      ['one', 'pushup,squat'],
      ['one', 'muscle-up'],
      ['one', ''],
      ['one', undefined],
      ['one', ['pushup', 'squat']],
      ['circuit', 'pushup'],
      ['circuit', 'pushup,nope'],
      [
        'circuit',
        Array(CIRCUIT_MAX + 1)
          .fill('pushup')
          .join(','),
      ],
    ] as const)
      expect(pickedFor(shape, param)).toBeNull();
    const six = pickedFor('circuit', Array(CIRCUIT_MAX).fill('squat').join(','));
    expect(six).toHaveLength(CIRCUIT_MAX);
    valid(fromShape('circuit', six ?? ['squat']));
  });

  it.each(shapes)('%s starts runnable from the picked exercises, named after them', (shape) => {
    const d = fromShape(shape);
    valid(d);
    expect(d.name).toBeNull();
    expect(toChallenge(d).name).toBe(
      shape === 'circuit' ? 'Push-ups, squats & sit-ups' : 'Push-ups',
    );
    expect(d.parts[0].steps[0].exercise).toBe('pushup');
    const plank = fromShape(shape, shape === 'circuit' ? ['plank', 'squat'] : ['plank']);
    valid(plank);
    expect(plank.parts[0].steps[0].exercise).toBe('plank');
    expect(summary(d).sets).toBe({ one: 1, sets: 5, circuit: 9, ladder: 7, buildup: 1 }[shape]);
  });

  it('starts sets with recovery and a build-up at 10 ending at 50 on day 30', () => {
    expect(ribbon(fromShape('sets')).filter((s) => s.kind === 'rest')).toHaveLength(4);
    expect(fromShape('buildup', ['wall-sit']).parts[0].steps[0].goal).toEqual({
      type: 'seconds',
      n: 20,
      last: 90,
    });
    const bars = growthBars(fromShape('buildup'), at);
    expect(bars).toHaveLength(30);
    expect([bars[0], bars[29]]).toEqual([10, 50]);
  });

  it.each([...SUGGESTED_CHALLENGES, ...SUGGESTED_HISTORY])(
    'round trips $challenge.name ($versionId)',
    ({ challenge }) => {
      const d = fromChallenge(challenge);
      expect(toChallenge(d)).toEqual(challenge);
      expect(fromChallenge(toChallenge(d))).toEqual(d);
      expect(sameAs(d, challenge)).toBe(true);
      expect(sameAs(setName(d, `${d.name}!`), challenge)).toBe(false);
    },
  );

  it('keeps a typed name across swaps, resets to automatic on null, and saves restart', () => {
    const d = fromShape('one');
    expect(autoName(swap(d, at, 'squat'))).toBe('Squats');
    expect(autoName(fromShape('circuit'))).toBe('Push-ups, squats & sit-ups');
    expect(autoName(addPart(fromShape('circuit'), 'one', ['pushup']))).toBe(
      'Push-ups, squats & sit-ups',
    );
    expect(
      autoName(addPart(addPart(fromShape('circuit'), 'one', ['plank']), 'one', ['lunge'])),
    ).toBe('Push-ups, squats & 3 more');
    const named = swap(setName(d, 'Morning'), at, 'plank');
    expect(toChallenge(named).name).toBe('Morning');
    expect(toChallenge(setName(named, null)).name).toBe('Plank');
    expect(toChallenge(setRestartOnMiss(named, true)).restartOnMiss).toBe(true);
  });

  it('compares goal keys by meaning and treats an all-training calendar as unchanged', () => {
    const c = toChallenge(fromShape('one'));
    const d = fromChallenge(c);
    expect(
      sameAs(
        {
          ...d,
          schedule: Array.from({ length: d.days }, () => 'training'),
          parts: [{ steps: [{ goal: { n: 20, type: 'reps' }, exercise: 'pushup' }], rounds: 1 }],
        },
        c,
      ),
    ).toBe(true);
    expect(sameAs(setGoal(d, at, { type: 'reps', n: 25 }), c)).toBe(false);
    expect(sameAs(setRestartOnMiss(d, true), c)).toBe(false);
    expect(sameAs(setDays(d, 30), c)).toBe(false);
    expect(sameAs(setDailyTotal(d, true), c)).toBe(false);
    expect(sameAs(restOnWeekday(d, 0, '2026-11-11', true), c)).toBe(false);
  });
});

describe('editing the spine', () => {
  it('offers rests inside a part and across parts, never first, final, or beside recovery', () => {
    const d = pair();
    expect([0, 1, 2].map((index) => restAllowed(d, { part: 0, index }))).toEqual([
      false,
      true,
      false,
    ]);
    const resting = addRest(d, { part: 0, index: 1 }, 20);
    expect(resting.parts[0].steps[1]).toEqual({
      exercise: 'rest',
      goal: { type: 'seconds', n: 20 },
    });
    expect([0, 1, 2, 3].map((index) => restAllowed(resting, { part: 0, index }))).toEqual([
      false,
      false,
      false,
      false,
    ]);
    expect(addRest(d, { part: 0, index: 0 }, 30)).toBe(d);
    expect(addRest(d, { part: 0, index: 2 }, 30)).toBe(d);
    expect(addRest(d, { part: 0, index: 1 }, 0)).toBe(d);
    expect(addRest(d, { part: 0, index: 1 }, 1.5)).toBe(d);
    expect(restAllowed(d, { part: 0, index: -1 })).toBe(false);
    expect(restAllowed(d, { part: 0, index: 3 })).toBe(false);
    expect(restAllowed(d, { part: 2, index: 0 })).toBe(false);
    const parts = addPart(fromShape('one'), 'one', ['plank']);
    expect(restAllowed(parts, { part: 0, index: 1 })).toBe(true);
    expect(restAllowed(parts, { part: 1, index: 0 })).toBe(true);
    const boundary = addRest(parts, { part: 0, index: 1 }, 60);
    expect(restAllowed(boundary, { part: 1, index: 0 })).toBe(false);
    valid(boundary);
  });

  it('allows a closing rest between rounds/rungs, including the last part, with no final ribbon dot', () => {
    for (const d of [
      setRounds(fromShape('one'), 0, 2),
      setLadder(fromShape('one'), 0, { shape: 'up', top: 3 }),
    ]) {
      expect(restAllowed(d, { part: 0, index: 1 })).toBe(true);
      const next = addRest(d, { part: 0, index: 1 }, 30);
      valid(next);
      expect(ribbon(next).at(-1)?.kind).toBe('set');
      expect(restAllowed(next, { part: 0, index: 1 })).toBe(false);
      expect(restAllowed(next, { part: 0, index: 2 })).toBe(false);
    }
    const repeated = setRounds(addPart(fromShape('one'), 'one', ['squat']), 1, 2);
    const leading = addRest(repeated, { part: 1, index: 0 }, 30);
    expect(leading).not.toBe(repeated);
    expect(restAllowed(leading, { part: 1, index: 2 })).toBe(false);
  });

  it('splits at a seam into editable parts with the same rounds, and refuses empty halves', () => {
    const d = setRounds(pair(), 0, 3);
    const next = splitAt(d, { part: 0, index: 1 });
    expect(
      next.parts.map((p) => ({ rounds: p.rounds, exercises: p.steps.map((s) => s.exercise) })),
    ).toEqual([
      { rounds: 3, exercises: ['pushup'] },
      { rounds: 3, exercises: ['squat'] },
    ]);
    valid(next);
    expect(splitAt(d, { part: 0, index: 0 })).toBe(d);
    expect(splitAt(d, { part: 0, index: 2 })).toBe(d);
    const resting = addRest(addRest(d, { part: 0, index: 1 }, 30), { part: 0, index: 3 }, 30);
    expect(splitAt(resting, { part: 0, index: 1 })).toBe(resting);
    const ladder = splitAt(addExercise(fromShape('ladder'), { part: 0, index: 1 }, 'squat'), {
      part: 0,
      index: 1,
    });
    expect(ladder.parts.map((part) => part.ladder)).toEqual([
      { shape: 'updown', top: 4 },
      { shape: 'updown', top: 4 },
    ]);
    expect(ladderTable(ladder, 1)).toEqual([[1, 2, 3, 4, 3, 2, 1]]);
    expect(summary(ladder)).toEqual({ sets: 14, moves: 1 });
    valid(ladder);
  });

  it.each<Shape>(['circuit', 'ladder'])(
    'keeps closing recovery on both repeated halves of a %s',
    (shape) => {
      const d =
        shape === 'ladder'
          ? addExercise(fromShape(shape), { part: 0, index: 1 }, 'squat')
          : fromShape(shape);
      const next = splitAt(d, { part: 0, index: 1 });
      expect(next.parts).toHaveLength(2);
      expect(roundRest(next, 0)).toBe(30);
      expect(roundRest(next, 1)).toBe(30);
      const items = ribbon(next);
      expect(items.slice(0, 4).map((item) => item.kind)).toEqual(['set', 'rest', 'set', 'rest']);
      expect(items.at(-1)?.kind).toBe('set');
      expect(next.parts[0].steps.map((row) => row.exercise)).toEqual(['pushup', 'rest']);
      valid(next);
      expect(d.parts).toHaveLength(1);
    },
  );

  it('does not copy a closing rest when splitting a single-round part', () => {
    const d = setRoundRest(addPart(pair(), 'one', ['plank']), 0, 20);
    const next = splitAt(d, { part: 0, index: 1 });
    expect(next.parts).toHaveLength(3);
    expect(roundRest(next, 0)).toBe(0);
    expect(roundRest(next, 1)).toBe(20);
    valid(next);
  });

  it('drops the part with its last exercise and removes rests stranded at the joins', () => {
    const d = addPart(
      addRest(addPart(fromShape('one'), 'one', ['squat']), { part: 0, index: 1 }, 30),
      'one',
      ['plank'],
    );
    const resting = addRest(d, { part: 1, index: 1 }, 20);
    const next = remove(resting, { part: 1, step: 0 });
    expect(next.parts.map((p) => p.steps.map((s) => s.exercise))).toEqual([
      ['pushup', 'rest'],
      ['plank'],
    ]);
    valid(next);
    const final = remove(next, { part: 1, step: 0 });
    expect(final.parts[0].steps.map((s) => s.exercise)).toEqual(['pushup']);
    expect(canRemove(final, at)).toBe(false);
    expect(remove(final, at)).toBe(final);
    expect(canRemove(final, { part: 4, step: 0 })).toBe(false);
    const rowRests = addRest(
      addExercise(addRest(pair(), { part: 0, index: 1 }, 20), { part: 0, index: 3 }, 'situp'),
      { part: 0, index: 3 },
      30,
    );
    const joined = remove(rowRests, { part: 0, step: 2 });
    expect(joined.parts[0].steps.map((s) => s.exercise)).toEqual(['pushup', 'rest', 'situp']);
    expect(canRemove(joined, { part: 0, step: 1 })).toBe(true);
    valid(remove(joined, { part: 0, step: 1 }));
    const leading = remove(addRest(pair(), { part: 0, index: 1 }, 30), at);
    expect(leading.parts[0].steps).toEqual([{ exercise: 'squat', goal: { type: 'reps', n: 30 } }]);
  });

  it('adds kind-specific goals and orders all offered exercises by the current phone placement', () => {
    const d = addExercise(fromShape('one'), { part: 0, index: 1 }, 'plank');
    expect(d.parts[0].steps[1].goal).toEqual({ type: 'seconds', n: 60 });
    const ladder = addExercise(fromShape('ladder'), { part: 0, index: 1 }, 'plank');
    expect(ladder.parts[0].steps[1].goal).toEqual({ type: 'rung', step: 10 });
    const added = setLadder(addPart(d, 'one', ['squat']), 1, { shape: 'updown', top: 4 });
    expect(added.parts[1].ladder).toEqual({ shape: 'updown', top: 4 });
    valid(added);
    const choices = exerciseChoices(d, { part: 0, index: 1 });
    expect(
      exerciseChoices(addPart(fromShape('one'), 'one', ['squat']), { part: 1, index: 0 })[0],
    ).toBe('pushup');
    expect([...choices].sort()).toEqual([...ONE_GO].sort());
    const firstMove = choices.findIndex(
      (e) => EXERCISES[e].placement !== EXERCISES.pushup.placement,
    );
    expect(
      choices
        .slice(0, firstMove)
        .every((e) => EXERCISES[e].placement === EXERCISES.pushup.placement),
    ).toBe(true);
    expect(
      choices.slice(firstMove).every((e) => EXERCISES[e].placement !== EXERCISES.pushup.placement),
    ).toBe(true);
  });

  it('edits frozen drafts without changing the challenge being customised', () => {
    const d = restOnWeekday(fromShape('ladder'), 0, '2026-11-11', true);
    for (const part of d.parts) {
      for (const row of part.steps) {
        Object.freeze(row.goal);
        Object.freeze(row);
      }
      Object.freeze(part.steps);
      if (part.ladder) Object.freeze(part.ladder);
      Object.freeze(part);
    }
    Object.freeze(d.parts);
    Object.freeze(d.schedule);
    Object.freeze(d.week);
    Object.freeze(d);
    const grown = setLadder(d, 0, { shape: 'updown', top: 5 });
    const edited = setGoal(
      addExercise(grown, { part: 0, index: 1 }, 'squat'),
      { part: 0, step: 1 },
      { type: 'reps', n: 30 },
    );
    valid(edited);
    valid(setDays(d, 30));
    expect(d.parts[0].ladder).toEqual({ shape: 'updown', top: 4 });
    expect(d.parts[0].steps).toHaveLength(2);
    expect(d.days).toBe(21);
    expect(d.schedule).toHaveLength(21);
  });
});

describe('goals, rounds, ladders, and daily totals', () => {
  it('builds push-ups 1–2–3–4–5–4–3–2–1 with a wall sit fixed at 30 s on every rung', () => {
    let d = setLadder(fromShape('ladder'), 0, { shape: 'updown', top: 5 });
    d = setGoal(
      addExercise(d, { part: 0, index: 1 }, 'wall-sit'),
      { part: 0, step: 1 },
      { type: 'seconds', n: 30 },
    );
    expect(ladderTable(d, 0)).toEqual([
      [1, 2, 3, 4, 5, 4, 3, 2, 1],
      [30, 30, 30, 30, 30, 30, 30, 30, 30],
    ]);
    expect(summary(d)).toEqual({ sets: 18, moves: 17 });
    expect(partPlacement(d, 0)).toBe('moves');
    expect(ribbon(d).filter((s) => s.kind === 'rest')).toHaveLength(8);
    expect(
      ribbon(d)
        .filter((s) => s.kind === 'set')
        .at(-1),
    ).toEqual({ kind: 'set', at: { part: 0, step: 1 }, round: 9, exercise: 'wall-sit' });
    valid(d);
    expect(
      ladderTable(setGoal(d, { part: 0, step: 1 }, { type: 'opposite', step: 2 }), 0)[1],
    ).toEqual([10, 8, 6, 4, 2, 4, 6, 8, 10]);
  });

  it('turns numeric targets into rungs entering a ladder, clears tests, and freezes the first displayed rung leaving', () => {
    const d = setTest(pair(), at, true);
    let ladder = setLadder(d, 0, { shape: 'down', top: 5 });
    expect(ladder.parts[0].steps[0]).toEqual({
      exercise: 'pushup',
      goal: { type: 'rung', step: 2 },
    });
    expect(ladder.parts[0].steps[1].goal).toEqual({ type: 'rung', step: 5 });
    ladder = setGoal(ladder, at, { type: 'rung', step: 2 });
    ladder = setGoal(ladder, { part: 0, step: 1 }, { type: 'opposite', step: 3 });
    const same = setLadder(ladder, 0, null);
    expect(same.parts[0]).toEqual({
      rounds: 5,
      steps: [
        { exercise: 'pushup', goal: { type: 'reps', n: 10 } },
        { exercise: 'squat', goal: { type: 'reps', n: 3 } },
      ],
    });
    valid(same);
    expect(setLadder(same, 0, null)).toBe(same);
    const closing = setLadder(fromShape('ladder'), 0, null);
    expect(closing.parts[0]).toMatchObject({ rounds: 4 });
    expect(closing.parts[0].steps.map((s) => s.goal)).toEqual([
      { type: 'reps', n: 1 },
      { type: 'seconds', n: 30 },
    ]);
    expect(setRounds(ladder, 0, 3)).toBe(ladder);
    expect(setLadder(d, 0, { shape: 'up', top: 11 })).toBe(d);
    expect(setLadder(d, 0, { shape: 'up', top: 1 })).toBe(d);
    expect(setLadder(d, 0, { shape: 'up', top: 2.5 })).toBe(d);
  });

  it('gives a part back unchanged after a look at the ladder, unless its exercises changed meanwhile', () => {
    const d = fromShape('sets');
    const before = d.parts[0];
    const ladder = enterLadder(d, 0);
    expect(ladder.parts[0].ladder).toEqual({ shape: 'updown', top: 5 });
    expect(leaveLadder(ladder, 0, before)).toEqual(d);
    // Swapped meanwhile: the old part can't come back, so the first rung repeats top-rung times.
    const swapped = swap(ladder, at, 'squat');
    const left = leaveLadder(swapped, 0, before);
    expect(left.parts[0]).toMatchObject({
      rounds: 5,
      steps: [{ exercise: 'squat' }, { exercise: 'rest' }],
    });
    // And back: the same top rung, however many times you switch.
    expect(enterLadder(left, 0).parts[0].ladder).toEqual({ shape: 'updown', top: 5 });
    expect(leaveLadder(d, 0, before)).toBe(d);
    expect(enterLadder(ladder, 0)).toBe(ladder);
    expect(enterLadder(fromShape('one'), 0).parts[0].ladder).toEqual({ shape: 'updown', top: 2 });
  });

  it.each([
    { n: 2, top: 5, step: 1 },
    { n: 10, top: 5, step: 2 },
    { n: 20, top: 5, step: 5 },
    { n: 20, top: 10, step: 2 },
    { n: 6, top: 4, step: 1 },
    { n: 14, top: 4, step: 2 },
  ])('chooses rung step $step for $n reps with top $top', ({ n, top, step }) => {
    const d = setGoal(fromShape('sets'), at, { type: 'reps', n });
    const next = setLadder(d, 0, { shape: 'up', top });
    expect(next.parts[0].steps[0].goal).toEqual({ type: 'rung', step });
    valid(next);
  });

  it('uses ten-second rungs for holds and turns Max into the exercise rung step when entering a ladder', () => {
    let d = addExercise(fromShape('sets'), { part: 0, index: 1 }, 'plank');
    d = addExercise(d, { part: 0, index: 2 }, 'squat');
    d = setGoal(d, { part: 0, step: 2 }, { type: 'max' });
    const next = setLadder(d, 0, { shape: 'up', top: 5 });
    expect(next.parts[0].steps.slice(0, 3).map((row) => row.goal)).toEqual([
      { type: 'rung', step: 5 },
      { type: 'rung', step: 10 },
      { type: 'rung', step: 1 },
    ]);
    expect(ladderTable(next, 0)).toEqual([
      [5, 10, 15, 20, 25],
      [10, 20, 30, 40, 50],
      [1, 2, 3, 4, 5],
    ]);
    valid(next);
  });

  it('preserves fixed and formula goals already authored inside a ladder when its top changes', () => {
    let d = addExercise(fromShape('ladder'), { part: 0, index: 1 }, 'plank');
    d = setGoal(d, { part: 0, step: 1 }, { type: 'seconds', n: 30 });
    const next = setLadder(d, 0, { shape: 'down', top: 3 });
    expect(ladderTable(next, 0)).toEqual([
      [3, 2, 1],
      [30, 30, 30],
    ]);
  });

  it('locates row goals after an earlier ladder expanded into several blocks', () => {
    let d = setLadder(addPart(fromShape('ladder'), 'one', ['squat']), 1, { shape: 'down', top: 3 });
    d = setGoal(d, { part: 1, step: 0 }, { type: 'opposite', step: 2 });
    expect(ladderTable(d, 1)).toEqual([[2, 4, 6]]);
    expect(growthBars(d, { part: 1, step: 0 })).toEqual(Array(21).fill(2));
    expect(setLadder(d, 1, null).parts[1].steps[0].goal).toEqual({ type: 'reps', n: 2 });
  });

  it('switches how a ladder row follows the rungs and starts growth from the exercise defaults', () => {
    const ladder = fromShape('ladder');
    // Reps always follow the rung; a hold may stay fixed while another row climbs.
    expect(setFollow(ladder, at, 'fixed')).toBe(ladder);
    const lone = fromShape('ladder', ['plank']);
    expect(setFollow(lone, at, 'fixed')).toBe(lone);
    const plank = { part: 0, step: 1 };
    const fixed = setFollow(addExercise(ladder, { part: 0, index: 1 }, 'plank'), plank, 'fixed');
    expect(fixed.parts[0].steps[1].goal).toEqual({ type: 'seconds', n: 60 });
    expect(setFollow(fixed, plank, 'opposite').parts[0].steps[1].goal).toEqual({
      type: 'opposite',
      step: 10,
    });
    const five = setGoal(ladder, at, { type: 'rung', step: 5 });
    expect(setFollow(five, at, 'opposite').parts[0].steps[0].goal).toEqual({
      type: 'opposite',
      step: 5,
    });
    const max = setGoal(fromShape('one', ['plank']), at, { type: 'max' });
    expect(setGrowing(max, at, true).parts[0].steps[0].goal).toEqual({
      type: 'seconds',
      n: 60,
      last: 120,
    });
    const grown = setGrowing(fromShape('one'), at, true);
    expect(grown.parts[0].steps[0].goal).toEqual({ type: 'reps', n: 20, last: 40 });
    expect(setGrowing(grown, at, false)).toEqual(fromShape('one'));
    // The switches show only where validation would take the change.
    expect([1, 2].map((days) => canGrow(setDays(fromShape('one'), days), at))).toEqual([
      false,
      true,
    ]);
    expect([2, 3].map((days) => canTest(setDays(grown, days), at))).toEqual([false, true]);
    expect(canTest(setDays(fromShape('one'), 2), at)).toBe(true);
    // Raising day 1 past the end carries the end; an end below day 1 is refused.
    expect(setGrowthEnd(grown, at, 'from', 50).parts[0].steps[0].goal).toEqual({
      type: 'reps',
      n: 50,
      last: 50,
    });
    expect(setGrowthEnd(grown, at, 'to', 60).parts[0].steps[0].goal).toEqual({
      type: 'reps',
      n: 20,
      last: 60,
    });
    expect(setGrowthEnd(grown, at, 'to', 10)).toBe(grown);
    expect(setGrowthEnd(fromShape('one'), at, 'to', 60)).toEqual(fromShape('one'));
  });

  it('keeps numbers, growth, and tests within a unit on swap and defaults a changed unit', () => {
    const d = setGrowth(setTest(pair(), at, true), at, 35);
    expect(swap(d, at, 'squat').parts[0].steps[0]).toEqual({
      exercise: 'squat',
      goal: { type: 'reps', n: 10, last: 35 },
      test: true,
    });
    expect(swap(d, at, 'plank').parts[0].steps[0].goal).toEqual({ type: 'seconds', n: 60 });
    expect(swap(swap(d, at, 'plank'), at, 'pushup').parts[0].steps[0].goal).toEqual({
      type: 'reps',
      n: 20,
    });
  });

  it('keeps rung and opposite formulas when swapping between reps and holds', () => {
    const d = fromShape('ladder');
    expect(
      swap(setGoal(d, at, { type: 'rung', step: 5 }), at, 'squat').parts[0].steps[0].goal,
    ).toEqual({ type: 'rung', step: 5 });
    const hold = swap(d, at, 'plank');
    expect(hold.parts[0].steps[0].goal).toEqual({ type: 'rung', step: 10 });
    expect(ladderTable(hold, 0)).toEqual([[10, 20, 30, 40, 30, 20, 10]]);
    const opposite = setGoal(hold, at, { type: 'opposite', step: 20 });
    const reps = swap(opposite, at, 'squat');
    expect(reps.parts[0].steps[0].goal).toEqual({ type: 'opposite', step: 1 });
    expect(ladderTable(reps, 0)).toEqual([[4, 3, 2, 1, 2, 3, 4]]);
    expect(swap(reps, at, 'plank').parts[0].steps[0].goal).toEqual({ type: 'opposite', step: 10 });
    valid(hold);
    valid(reps);
  });

  it('keeps Max across exercise units', () => {
    const max = setGoal(fromShape('one'), at, { type: 'max' });
    const hold = swap(max, at, 'plank');
    expect(hold.parts[0].steps[0].goal).toEqual({ type: 'max' });
    expect(swap(hold, at, 'squat').parts[0].steps[0].goal).toEqual({ type: 'max' });
    valid(hold);
  });

  it('swaps a fixed hold in a ladder for reps that follow the rung', () => {
    const plank = { part: 0, step: 1 };
    const d = setFollow(
      addExercise(fromShape('ladder'), { part: 0, index: 1 }, 'plank'),
      plank,
      'fixed',
    );
    const squats = swap(d, plank, 'squat');
    expect(squats.parts[0].steps[1].goal).toEqual({ type: 'rung', step: 1 });
    valid(squats);
  });

  it('returns the same draft when a row edit changes nothing', () => {
    const d = fromShape('ladder');
    expect(setGrowth(d, at, 30)).toBe(d);
    expect(setGrowth(d, at, null)).toBe(d);
    expect(setGoal(d, at, { step: 1, type: 'rung' })).toBe(d);
    expect(setTest(d, at, false)).toBe(d);
    expect(swap(d, at, 'pushup')).toBe(d);
    const grown = setGrowth(fromShape('one'), at, 40);
    expect(setGrowth(grown, at, 40)).toBe(grown);
    expect(setGrowth(grown, at, 50)).not.toBe(grown);
  });

  it('preserves draft identity for unchanged part, rest, calendar, and challenge settings', () => {
    const d = fromShape('sets');
    expect(setRounds(d, 0, 5)).toBe(d);
    expect(setRoundRest(d, 0, 30)).toBe(d);
    expect(setRest(d, { part: 0, step: 1 }, 30)).toBe(d);
    expect(setDays(d, 21)).toBe(d);
    expect(setName(d, null)).toBe(d);
    expect(setRestartOnMiss(d, false)).toBe(d);
    expect(setDailyTotal(d, false)).toBe(d);
    expect(restOnWeekday(d, 0, '2026-11-11', false)).toBe(d);
    const resting = restOnWeekday(d, 0, '2026-11-11', true);
    expect(restOnWeekday(resting, 0, '2026-11-11', true)).toBe(resting);
    expect(setDays(resting, 21)).toBe(resting);
    const ladder = fromShape('ladder');
    expect(setLadder(ladder, 0, { shape: 'updown', top: 4 })).toBe(ladder);
  });

  it('permits typed positive integers beyond the slider and refuses invalid units, counts, and formulas', () => {
    const d = fromShape('one');
    expect(setGoal(d, at, { type: 'reps', n: 201 }).parts[0].steps[0].goal).toEqual({
      type: 'reps',
      n: 201,
    });
    expect(setGoal(d, at, { type: 'max' }).parts[0].steps[0].goal).toEqual({ type: 'max' });
    for (const n of [0, -1, 2.5, NaN, Infinity])
      expect(setGoal(d, at, { type: 'reps', n })).toBe(d);
    expect(setGoal(d, at, { type: 'seconds', n: 30 })).toBe(d);
    expect(setGoal(d, at, { type: 'rung', step: 1 })).toBe(d);
    const ladder = fromShape('ladder');
    expect(setGoal(ladder, at, { type: 'rung', step: 0 })).toBe(ladder);
    expect(setTest(ladder, at, true)).toBe(ladder);
    for (const n of [0, 201, 1.5]) expect(setRounds(d, 0, n)).toBe(d);
    const one = setRounds(fromShape('sets'), 0, 1);
    expect(one.parts[0].steps).toHaveLength(1);
    valid(one);
  });

  it('refuses edits that would exceed workout capacity', () => {
    let d = setRounds(fromShape('one'), 0, 10);
    for (let i = 1; i < 20; i++) d = addExercise(d, { part: 0, index: i }, 'pushup');
    expect(summary(d).sets).toBe(200);
    expect(addExercise(d, { part: 0, index: 20 }, 'squat')).toBe(d);
    expect(addPart(d, 'one', ['squat'])).toBe(d);
    expect(setLadder(d, 0, { shape: 'updown', top: 10 })).toBe(d);
  });

  it('allows daily total only for one finite untested row in one ordinary round', () => {
    const d = fromShape('one');
    expect(dailyTotalAllowed(d)).toBe(true);
    const total = setDailyTotal(d, true);
    expect(total.dailyTotal).toBe(true);
    expect(setGoal(total, at, { type: 'max' })).toBe(total);
    expect(setTest(total, at, true)).toBe(total);
    expect(setGrowth(total, at, 50).dailyTotal).toBe(true);
    expect(setDailyTotal(total, false).dailyTotal).toBe(false);
    expect(addExercise(total, { part: 0, index: 1 }, 'squat').dailyTotal).toBe(false);
    expect(setRounds(total, 0, 2).dailyTotal).toBe(false);
    for (const blocked of [
      pair(),
      fromShape('sets'),
      fromShape('ladder'),
      addPart(d, 'one', ['pushup']),
      setGoal(d, at, { type: 'max' }),
      setTest(d, at, true),
    ]) {
      expect(dailyTotalAllowed(blocked)).toBe(false);
      expect(setDailyTotal(blocked, true)).toBe(blocked);
    }
  });
});

it('names the day a growing goal tops out: the last training day, or the one before a test', () => {
  const schedule = ['training', 'training', 'training', 'rest'] as const;
  expect(climbEnd({ days: 4, schedule }, false)).toBe(3);
  expect(climbEnd({ days: 4, schedule }, true)).toBe(2);
  expect(climbEnd({ days: 5 }, false)).toBe(5);
});

it('splits a repeated part right after a rest in its middle, that rest closing the left half', () => {
  const d = addRest(fromShape('circuit'), { part: 0, index: 1 }, 20);
  const next = splitAt(d, { part: 0, index: 2 });
  expect(next).not.toBe(d);
  expect(next.parts.map((p) => p.steps.map((s) => s.exercise))).toEqual([
    ['pushup', 'rest'],
    ['squat', 'situp', 'rest'],
  ]);
});

it.each(['sets', 'ladder'] as const)(
  'keeps closing recovery when deleting the last exercise of a %s part',
  (shape) => {
    const d = addRest(
      addExercise(fromShape(shape), { part: 0, index: 1 }, 'squat'),
      { part: 0, index: 1 },
      30,
    );
    const next = remove(setRoundRest(d, 0, 60), { part: 0, step: 2 });
    expect(next.parts[0].steps.map(({ exercise }) => exercise)).toEqual(['pushup', 'rest']);
    expect(roundRest(next, 0)).toBe(60);
    expect(
      sessionOn(toChallenge(next), 1)
        .flatMap((block) => block.steps)
        .filter((row) => row.exercise === 'rest')
        .every((row) => row.goal.type === 'seconds' && row.goal.n === 60),
    ).toBe(true);
    valid(next);
  },
);

it('lets a tested row become Max and then shorten to a single day', () => {
  const max = setGoal(setTest(fromShape('one'), at, true), at, { type: 'max' });
  expect(max.parts[0].steps[0]).toEqual({ exercise: 'pushup', goal: { type: 'max' } });
  const one = setDays(max, 1);
  expect(toChallenge(one).days).toBe(1);
  expect(sessionOn(toChallenge(one), 1)[0].steps[0].goal).toEqual({ type: 'max' });
});

describe('a part from a shape card', () => {
  it('adds the shape as a new last part, the welcome card as it starts', () => {
    const d = addPart(fromShape('one'), 'ladder', ['squat']);
    expect(d.parts[1]).toEqual(fromShape('ladder', ['squat']).parts[0]);
    const circuit = addPart(d, 'circuit', ['plank', 'lunge']);
    expect(circuit.parts[2].steps.filter((s) => s.exercise !== 'rest')).toHaveLength(2);
    // Only the parts: a build-up part leaves the run's days alone.
    expect(addPart(d, 'buildup', ['plank']).days).toBe(d.days);
  });

  it('builds a whole part up and back, leaving rows that already grow as they are', () => {
    const d = setGrowthEnd(
      setGrowing(fromShape('circuit'), { part: 0, step: 0 }, true),
      { part: 0, step: 0 },
      'to',
      70,
    );
    expect(partGrows(d, 0)).toBe(true);
    const up = setBuildUp(d, 0, true);
    const rows = up.parts[0].steps.filter((s) => s.exercise !== 'rest');
    expect(rows.every((s) => 'last' in s.goal && s.goal.last !== undefined)).toBe(true);
    expect(rows[0].goal).toEqual(d.parts[0].steps[0].goal);
    expect(partGrows(setBuildUp(up, 0, false), 0)).toBe(false);
    valid(up);
  });

  it('offers build up only to same rounds with the training days to climb', () => {
    expect(canBuildUp(fromShape('ladder'), 0)).toBe(false);
    expect(setBuildUp(fromShape('ladder'), 0, true)).toEqual(fromShape('ladder'));
    const oneDay = setDays(fromShape('sets'), 1);
    expect(buildUpFits(oneDay)).toBe(false);
    expect(canBuildUp(oneDay, 0)).toBe(false);
    expect(canBuildUp(fromShape('sets'), 0)).toBe(true);
  });
});

it('counts as complex, for the free limit, anything past one exercise with rests', () => {
  const complex = (shape: Shape, exercises: [ExerciseId, ...ExerciseId[]]) =>
    isComplex(fromShape(shape, exercises).parts);
  expect(complex('one', ['pushup'])).toBe(false);
  expect(complex('sets', ['pushup'])).toBe(false);
  expect(complex('circuit', ['pushup', 'squat'])).toBe(true);
  expect(complex('ladder', ['pushup'])).toBe(true);
  expect(complex('buildup', ['pushup'])).toBe(false);
  const sets = fromShape('sets', ['pushup']);
  expect(isComplex(addPart(sets, 'sets', ['pushup']).parts)).toBe(true);
  expect(overFreeLimit(1, fromShape('ladder', ['pushup']).parts)).toBe(false);
  expect(overFreeLimit(2, fromShape('ladder', ['pushup']).parts)).toBe(true);
  expect(overFreeLimit(2, sets.parts)).toBe(false);
  expect(overFreeLimit(null, fromShape('ladder', ['pushup']).parts)).toBe(false);
});

it('keeps ours a template: other numbers stay ours and free; other exercises, order, parts or ladders count', () => {
  const floor = SUGGESTED_CHALLENGES.find(({ challenge }) => challenge.name === 'Floor circuit');
  if (!floor) throw new Error('Floor circuit is one of ours');
  const ours = fromChallenge(floor.challenge);
  const first = { part: 0, step: 0 };
  expect(isOurs(ours.parts)).toBe(true);
  expect(countsToLimit(ours.parts)).toBe(false);
  expect(countsToLimit(setRounds(setGoal(ours, first, { type: 'reps', n: 25 }), 0, 5).parts)).toBe(
    false,
  );
  expect(countsToLimit(swap(ours, first, 'squat').parts)).toBe(true);
  expect(countsToLimit(remove(ours, first).parts)).toBe(true);
  expect(countsToLimit(enterLadder(ours, 0).parts)).toBe(true);
  expect(countsToLimit(addPart(ours, 'sets', ['pushup']).parts)).toBe(true);
  expect(overFreeLimit(2, swap(ours, first, 'squat').parts)).toBe(true);
});
