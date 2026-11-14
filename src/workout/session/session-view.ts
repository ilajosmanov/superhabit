import type { ActorRefFrom, SnapshotFrom } from 'xstate';

import type { Exercise, Measured } from '@/exercises/exercise';
import { EXERCISES, type Progress } from '@/exercises/registry';

import { NONE } from './framing';
import { current, lastExercise, samePlacement, started } from './counting';
import type { workoutSession } from './session';

const STAGES = ['switching', 'finished', 'resting', 'countdown', 'paused'] as const;

/** What the screen renders. Hides the keyed counters and per-exercise report types. */
export type SessionView = ReturnType<typeof sessionView>;
export type SessionLayout = ReturnType<typeof sessionLayout>;
export type SessionActor = ActorRefFrom<typeof workoutSession>;

/** Selector for useSelector(..., shallowEqual). Pure. */
export function sessionLayout(snapshot: SnapshotFrom<typeof workoutSession>) {
  const c = snapshot.context;
  const { exercise: id, goal } = lastExercise(c);
  const tally: Progress = c[id];
  const unit: 'reps' | 'seconds' = EXERCISES[id].kind === 'hold' ? 'seconds' : 'reps';
  const { set, sets, next: after } = c.details[c.step];
  const stage = STAGES.find((s) => snapshot.matches(s)) ?? 'counting';
  const rest = current(c).goal;
  // Annotated to hide the per-exercise counter types: what the between-sets prompt shows.
  const next: Pick<Exercise<Progress, Measured>, 'name' | 'place' | 'steps' | 'hint'> | null = after
    ? EXERCISES[after.exercise]
    : null;
  return {
    stage,
    /** The current set's exercise; in switching and finished, the set just done. */
    exercise: id,
    name: EXERCISES[id].name,
    /** The current set's goal; in switching, resting and finished, the set just done's. */
    goal,
    /** Infinity = open-ended. */
    target: goal.type === 'reps' ? goal.n : Infinity,
    unit,
    goalS: goal.type === 'seconds' ? goal.n : Infinity,
    countdown: stage === 'countdown' ? c.countdown : null,
    /** A timed rest's length in seconds; null outside one, and for an open-ended rest. */
    restS: stage === 'resting' && rest.type === 'seconds' ? rest.n : null,
    /** Seconds left of a timed rest; null outside one, and for an open-ended rest. */
    restLeftS:
      stage === 'resting' && rest.type === 'seconds' ? Math.max(0, rest.n - c.stepS) : null,
    samePlacement: samePlacement(c),
    reps: tally.reps,
    waiting: tally.phase === 'waiting',
    started: started(c),
    /** Finished through the last step rather than `end`, met goals or not. */
    reachedEnd: c.reachedEnd,
    /** 1-based. */
    set,
    sets,
    /** The set after this one (stable references, for shallowEqual). */
    next,
    /** The next set's exercise, for its figure. */
    nextExercise: after?.exercise ?? null,
    nextGoal: after?.goal ?? null,
    /** Ask after 10 seconds of active tracking, any attempt, or an interruption from tracking/camera failure. */
    askFeedback: c.feedbackEligible || c.trackingS >= 10,
    muted: c.muted,
    skeleton: c.skeleton && stage !== 'resting' && stage !== 'finished',
    camera: c.camera,
    /** The camera has a video output to film with; false for the rest of the session once it drops it. */
    filming: c.video !== undefined && !c.videoLost,
    /** Too little free space: the session counts without filming, and says so. */
    lowSpace: c.lowSpace,
    /** The last phrase the coach said (set even when muted); cleared ~3 s later. */
    caption: c.caption,
    /** Body parts out of frame while phase is 'waiting', ~1 s stable; [] when all in or not waiting. */
    // Ending a set while still waiting would otherwise carry its parts into switching.
    missing: stage !== 'counting' ? NONE : c.framed ? c.missing : EXERCISES[id].parts,
    /** This set's latest rep call (a stable reference); null before the first. */
    call: c.attempts.at(-1) ?? null,
    /** 'rep' for ~600 ms after a counted rep, 'noRep' for ~1000 ms after a no-rep. */
    flash: c.flash,
    /** This set, in order. */
    attempts: c.attempts,
    /** Current exercise's thresholds, deg. */
    gauge: EXERCISES[id].gauge,
    /** Finished sets; on 'finished' includes the last (possibly partial) set. */
    results: c.results,
    /** Anything was counted: a rep, a no-rep or held time. Leaving without Done then asks first. */
    counted: c.counted,
    /** Finished and every file final, so the sets' videos (`results[].takes`) are safe to play. */
    final: snapshot.matches({ finished: { files: 'ready' } }),
    left:
      snapshot.matches({ finished: { decision: 'kept' } }) ||
      snapshot.matches({ finished: { decision: 'discarded' } }),
    failed: snapshot.matches({ finished: { decision: 'failed' } }),
    /** A take is being filmed (the REC dot). */
    recording: c.take !== null,
    /** Counting can't go on: 'camera' (Resume retries it) or 'tracking' (only End). */
    broken: c.broken,
    /** Changes on each camera retry: the camera mounts afresh. */
    cameraTry: c.cameraTry,
  };
}

export const elapsedSeconds = (snapshot: SnapshotFrom<typeof workoutSession>) =>
  snapshot.context.elapsedS;

export function heldSeconds(snapshot: SnapshotFrom<typeof workoutSession>) {
  const c = snapshot.context;
  return Math.floor(c[lastExercise(c).exercise].heldMs / 1000);
}

/** Complete totals for the Done page and other settled snapshots. */
export function sessionView(snapshot: SnapshotFrom<typeof workoutSession>) {
  return {
    ...sessionLayout(snapshot),
    elapsedS: elapsedSeconds(snapshot),
    heldS: heldSeconds(snapshot),
  };
}
