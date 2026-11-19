import type { ActorRefFrom, SnapshotFrom } from 'xstate';

import type { Exercise, Measured } from '@/exercises/exercise';
import { EXERCISES, type Progress } from '@/exercises/registry';

import { NONE } from './framing';
import { current, lastExercise, samePlacement, started } from './counting';
import type { workoutSession } from './session';

const STAGES = ['switching', 'finished', 'resting', 'countdown', 'paused'] as const;

export type SessionView = ReturnType<typeof sessionView>;
export type SessionLayout = ReturnType<typeof sessionLayout>;
export type SessionActor = ActorRefFrom<typeof workoutSession>;

export function sessionLayout(snapshot: SnapshotFrom<typeof workoutSession>) {
  const c = snapshot.context;
  const { exercise: id, goal } = lastExercise(c);
  const tally: Progress = c[id];
  const unit: 'reps' | 'seconds' = EXERCISES[id].kind === 'hold' ? 'seconds' : 'reps';
  const { set, sets, next: after } = c.details[c.step];
  const stage = STAGES.find((s) => snapshot.matches(s)) ?? 'counting';
  const rest = current(c).goal;
  const next: Pick<Exercise<Progress, Measured>, 'name' | 'place' | 'steps' | 'hint'> | null = after
    ? EXERCISES[after.exercise]
    : null;
  return {
    stage,
    exercise: id,
    name: EXERCISES[id].name,
    goal,
    target: goal.type === 'reps' ? goal.n : Infinity,
    unit,
    goalS: goal.type === 'seconds' ? goal.n : Infinity,
    countdown: stage === 'countdown' ? c.countdown : null,
    restS: stage === 'resting' && rest.type === 'seconds' ? rest.n : null,
    restLeftS:
      stage === 'resting' && rest.type === 'seconds' ? Math.max(0, rest.n - c.stepS) : null,
    samePlacement: samePlacement(c),
    reps: tally.reps,
    waiting: tally.phase === 'waiting',
    started: started(c),
    reachedEnd: c.reachedEnd,
    set,
    sets,
    next,
    nextExercise: after?.exercise ?? null,
    nextGoal: after?.goal ?? null,
    askFeedback: c.feedbackEligible || c.trackingS >= 10,
    muted: c.muted,
    skeleton: c.skeleton && stage !== 'resting' && stage !== 'finished',
    camera: c.camera,
    filming: c.video !== undefined && !c.videoLost,
    lowSpace: c.lowSpace,
    caption: c.caption,
    missing: stage !== 'counting' ? NONE : c.framed ? c.missing : EXERCISES[id].parts,
    call: c.attempts.at(-1) ?? null,
    flash: c.flash,
    attempts: c.attempts,
    gauge: EXERCISES[id].gauge,
    results: c.results,
    counted: c.counted,
    final: snapshot.matches({ finished: { files: 'ready' } }),
    left:
      snapshot.matches({ finished: { decision: 'kept' } }) ||
      snapshot.matches({ finished: { decision: 'discarded' } }),
    recording: c.take !== null,
    broken: c.broken,
    cameraTry: c.cameraTry,
  };
}

export const elapsedSeconds = (snapshot: SnapshotFrom<typeof workoutSession>) =>
  snapshot.context.elapsedS;

export function heldSeconds(snapshot: SnapshotFrom<typeof workoutSession>) {
  const c = snapshot.context;
  return Math.floor(c[lastExercise(c).exercise].heldMs / 1000);
}

export function sessionView(snapshot: SnapshotFrom<typeof workoutSession>) {
  return {
    ...sessionLayout(snapshot),
    elapsedS: elapsedSeconds(snapshot),
  };
}
