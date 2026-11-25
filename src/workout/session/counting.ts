import type { PoseDetection } from 'reprepgo-pose';

import { settle, type Framing } from './framing';
import { repPhrase, startPhrase } from '@/workout/coach/phrase';
import { exerciseText } from '@/workout/exercise-words';
import { done, type FlatSteps } from '@/workout/plan/plan';
import type { Attempt } from '@/workout/plan/results';
import {
  EXERCISES,
  outOfFrame,
  type Counters,
  type ExerciseId,
  type Pose,
  type Progress,
} from '@/exercises/registry';

export type Live = {
  angle: number | null;
  lowest: number | null;
  joints: readonly [number, number, number] | null;
};

export type Counting = Counters &
  Framing & {
    steps: FlatSteps;
    step: number;
    framed: boolean;
    attempts: readonly Attempt[];
  };

type Plan = Pick<Counting, 'steps' | 'step'>;

export const current = (c: Plan) => c.steps[c.step];

export function lastExercise(c: Plan) {
  for (let i = c.step; i >= 0; i -= 1) {
    const step = c.steps[i];
    if (step.exercise !== 'rest') return step;
  }
  return c.steps[0];
}

export const samePlacement = (c: Plan) => {
  const next = c.steps[c.step + 1];
  return (
    next !== undefined &&
    next.exercise !== 'rest' &&
    EXERCISES[next.exercise].placement === EXERCISES[lastExercise(c).exercise].placement
  );
};

export const started = (c: Plan & Counters) => {
  const { reps, noReps, heldMs }: Progress = c[lastExercise(c).exercise];
  return reps + noReps > 0 || heldMs > 0;
};

function stepCounter<K extends ExerciseId>(c: Counters, id: K, pose: Pose, nowMs: number) {
  const exercise = EXERCISES[id];
  const sample = exercise.measure(pose);
  const next = exercise.step(c[id], sample, nowMs);
  const patch: Partial<Counters> = {};
  patch[id] = next;
  const readout = exercise.live(next);
  const live: Live = {
    angle: sample ? readout.signal : null,
    lowest: readout.lowest,
    joints: sample?.joints ?? null,
  };
  return { next, patch, live };
}

export function expireCounter<K extends ExerciseId>(c: Counters, id: K) {
  const patch: Partial<Counters> = {};
  patch[id] = EXERCISES[id].reset(c[id]);
  return patch;
}

export function countFrame(c: Counting, result: PoseDetection) {
  const t = result.timestampMs;
  const { exercise: id, goal } = lastExercise(c);
  const prev: Progress = c[id];
  const { next, patch, live } = stepCounter(c, id, result, t);
  const update: Partial<Counting> = { ...patch };
  const say: string[] = [];
  let flash: 'rep' | 'noRep' | null = null;

  const rep = next.lastRep;
  if (rep && (next.reps > prev.reps || next.noReps > prev.noReps)) {
    const { counted, depth } = rep;
    if (EXERCISES[id].kind !== 'hold') {
      if (rep.startMs === null || rep.endMs === null)
        throw new Error('Cycle and sequence attempts must have start and end times');
      update.attempts = [
        ...c.attempts,
        {
          startMs: rep.startMs,
          bottomMs: rep.bottomMs,
          endMs: rep.endMs,
          counted,
          depth,
          cue: rep.cues[0] ?? null,
        },
      ];
    }
    flash = counted ? 'rep' : 'noRep';
  }
  const text =
    (!done(goal, next) ? repPhrase(prev, next, rep?.cues) : null) ??
    (started(c) ? null : startPhrase(prev.phase, next.phase));
  if (text) say.push(text);
  else if (next.told && next.told !== prev.told) say.push(exerciseText(next.told));

  const parts = next.phase === 'waiting' ? outOfFrame(result.landmarks, EXERCISES[id].parts) : null;
  const framing = settle(c, parts, t);
  if (framing.patch) Object.assign(update, framing.patch);
  if (!c.framed && (!parts?.length || framing.patch?.missing !== undefined)) update.framed = true;
  if (framing.phrase) say.push(framing.phrase);
  const waiting =
    next.phase !== 'waiting'
      ? null
      : result.landmarks.length === 0
        ? 'no body'
        : parts?.length
          ? `out of frame: ${parts.join(', ')}`
          : 'start position';
  return { update, live, flash, say, phase: next.phase, waiting };
}

export function stepDetails(steps: FlatSteps) {
  let set = 0;
  const numbers = steps.map((step) => (step.exercise === 'rest' ? set : ++set));
  let next: Extract<FlatSteps[number], { exercise: ExerciseId }> | null = null;
  return steps
    .map((_, index) => {
      const step = steps[steps.length - 1 - index];
      const detail = { set: numbers[steps.length - 1 - index], sets: set, next };
      if (step.exercise !== 'rest') next = step;
      return detail;
    })
    .reverse();
}
