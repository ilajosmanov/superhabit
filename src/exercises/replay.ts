import { credible, type Pose } from '@/exercises/body/geometry';
import type { Progress } from '@/exercises/kinds/progress';
import type { Placement } from '@/exercises/exercise';
import { EXERCISES, orientation } from '@/exercises/registry';

export type ReplayExercise<S extends Progress, M> = {
  initial: S;
  reset(s: S): S;
  step(s: S, sample: M | null, nowMs: number): S;
  measure(pose: Pose): M | null;
};

type Point = readonly [x: number, y: number, z: number, visibility: number];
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

export function* replaySteps<S extends Progress, M>(ex: ReplayExercise<S, M>, trace: ReplayTrace) {
  const stretches = trace.header?.stretches;
  const pauses = stretches?.filter((stretch) => stretch.kind === 'paused') ?? [];
  let pause = 0;
  let state = ex.initial;
  for (const frame of trace.frames) {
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
      if (!live || frame.waiting === 'counter suspended') continue;
    }
    const previous = state;
    const pose = toPose(frame, trace.header);
    state = ex.step(state, credible(pose) ? ex.measure(pose) : null, frame.t);
    yield { frame, previous, state };
  }
}
