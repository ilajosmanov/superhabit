import { credible, type Pose } from '@/exercises/body/geometry';
import type { Progress } from '@/exercises/kinds/progress';
import type { Placement } from '@/exercises/exercise';
import { EXERCISES, orientation } from '@/exercises/registry';

/** What a replay needs of an exercise: its counter and its measure. */
export type ReplayExercise<S extends Progress, M> = {
  initial: S;
  reset(s: S): S;
  step(s: S, sample: M | null, nowMs: number): S;
  measure(pose: Pose): M | null;
};

// A recorded set as the replay reads it: the shape of storage's trace file (trace-file.ts), which this
// layer may not import.
type Point = readonly [x: number, y: number, z: number, visibility: number];
/** A frame's pose dots, `t` ms after the set's first frame; `waiting`: why the counter waited. */
type Frame = {
  t: number;
  landmarks: readonly Point[];
  world: readonly Point[];
  down?: readonly [x: number, y: number, z: number];
  waiting?: string | null;
};
type Filmed = {
  exercise?: string;
  camera?: { width: number; height: number } | null;
};
type Stretch = {
  kind: 'countdown' | 'waiting' | 'counting' | 'paused';
  startMs: number;
  endMs: number;
};

/**
 * A recorded frame's dots as the counters read them. Clips from before the camera was noted lack the
 * frame's size: the phone stood the way their exercise asks, so 480×640 upright, 640×480 on its
 * long edge.
 */
export function toPose(frame: Frame, filmed?: Filmed): Pose {
  const landmark = ([x, y, z, visibility]: Point) => ({ x, y, z, visibility });
  const placements: Partial<Record<string, { placement: Placement }>> = EXERCISES;
  const placement = placements[filmed?.exercise ?? '']?.placement;
  const upright = placement !== undefined && orientation(placement) === 'portrait';
  return {
    landmarks: frame.landmarks.map(landmark),
    worldLandmarks: frame.world.map(landmark),
    frameWidth: filmed?.camera?.width ?? (upright ? 480 : 640),
    frameHeight: filmed?.camera?.height ?? (upright ? 640 : 480),
    ...(frame.down && { down: { x: frame.down[0], y: frame.down[1], z: frame.down[2] } }),
  };
}

export type ReplayTrace = {
  frames: readonly Frame[];
  header?: Filmed & { stretches?: readonly Stretch[] };
};

/**
 * A set's trace through its counter again, frame by frame as the session counted it: only while it was
 * waiting or counting, reset after each pause, on detector timestamps. Yields each counted frame with the
 * counter before and after it. Drives the clip tests and the live count drawn into a shared video.
 */
export function* replaySteps<S extends Progress, M>(ex: ReplayExercise<S, M>, trace: ReplayTrace) {
  const stretches = trace.header?.stretches;
  const pauses = stretches?.filter((stretch) => stretch.kind === 'paused') ?? [];
  let pause = 0;
  let state = ex.initial;
  for (const frame of trace.frames) {
    // Session events use the last frame's time: reset after that frame, keeping accumulated totals.
    while (pause < pauses.length && pauses[pause].startMs < frame.t) {
      state = ex.reset(state);
      pause++;
    }
    if (stretches) {
      const live = stretches.some(
        (stretch) =>
          (stretch.kind === 'waiting' || stretch.kind === 'counting') &&
          frame.t >= stretch.startMs &&
          frame.t <= stretch.endMs,
      );
      // Touching endpoints can also belong to countdown/pause; the frame records which side saw it.
      // 'counter suspended' is session.ts's waiting reason for the frame that pauses the counter.
      if (!live || frame.waiting === 'counter suspended') continue;
    }
    const previous = state;
    // As the session does: dots that can't be a body are no body (older clips still hold them).
    const pose = toPose(frame, trace.header);
    state = ex.step(state, credible(pose) ? ex.measure(pose) : null, frame.t);
    yield { frame, previous, state };
  }
}
