import { assign, fromPromise, setup } from 'xstate';

import { Joint } from 'reprepgo-pose/joints';

import { JOINTS } from '@/components/skeleton';
import { inFrame } from '@/exercises/body/geometry';
import { smooth, type Smooth } from '@/exercises/body/smooth';
import { median } from '@/lib/median';
import { traceOf } from '@/storage/set-files';
import { decodeTrace, type RecordedFrame } from '@/storage/trace-file';
import { warn } from '@/lib/log';

export type ReplayTake = {
  times: Float64Array;
  points: Float32Array;
  mirrored: boolean;
  frameAspect: number;
};
type ReplayTakes = readonly (ReplayTake | null)[];

const TAKE_MARGIN_MS = 100;
const TRACKING_GAP_MS = 100;
const STRIDE = JOINTS * 2;
const TUNING = { minCutoff: 3, beta: 64 };
const ON_ITS_HEAD_M = 0.4;

function headBelowHips({ world, down }: RecordedFrame) {
  if (!down || world.length === 0) return null;
  const drop = (j: number) => world[j][0] * down[0] + world[j][1] * down[1] + world[j][2] * down[2];
  return drop(Joint.NOSE) - (drop(Joint.LEFT_HIP) + drop(Joint.RIGHT_HIP)) / 2;
}

function upsideDown(frames: readonly RecordedFrame[]) {
  const hidden = Array.from({ length: frames.length }, () => false);
  let start = 0;
  for (let i = 1; i <= frames.length; i++) {
    const lost =
      i === frames.length ||
      frames[i].t - frames[i - 1].t > TRACKING_GAP_MS ||
      frames[i].landmarks.length === 0;
    if (!lost) continue;
    const drop = median(frames.slice(start, i).flatMap((frame) => headBelowHips(frame) ?? []));
    if (drop !== null && drop > ON_ITS_HEAD_M) hidden.fill(true, start, i);
    start = i;
  }
  return hidden;
}

function drawingPoints(frames: readonly RecordedFrame[]) {
  const hidden = upsideDown(frames);
  const points = new Float32Array(frames.length * STRIDE).fill(NaN);
  for (const direction of [1, -1]) {
    const filters: (Smooth | undefined)[] = [];
    let previous = -Infinity;
    for (
      let i = direction === 1 ? 0 : frames.length - 1;
      i >= 0 && i < frames.length;
      i += direction
    ) {
      const { t } = frames[i];
      const landmarks = hidden[i] ? [] : frames[i].landmarks;
      const time = direction * t;
      if (time - previous > TRACKING_GAP_MS || landmarks.length === 0) filters.length = 0;
      previous = time;
      for (const [j, [x, y, z, visibility]] of landmarks.slice(0, JOINTS).entries()) {
        const k = 2 * j;
        if (!inFrame({ x, y, z, visibility })) {
          filters[k] = filters[k + 1] = undefined;
          continue;
        }
        const across = smooth(filters[k], x, time / 1000, TUNING);
        const down = smooth(filters[k + 1], y, time / 1000, TUNING);
        filters[k] = across;
        filters[k + 1] = down;
        const at = i * STRIDE + k;
        points[at] = direction === 1 ? across.x : (points[at] + across.x) / 2;
        points[at + 1] = direction === 1 ? down.x : (points[at + 1] + down.x) / 2;
      }
    }
  }
  return points;
}

function replayTakes({ header, frames }: ReturnType<typeof decodeTrace>): ReplayTakes {
  const { camera } = header;
  return header.takes.map(({ endMs, videoAnchorMs }) => {
    if (videoAnchorMs === null || !camera) return null;
    const filmed = frames.filter(({ t }) => t >= videoAnchorMs && t <= endMs + TAKE_MARGIN_MS);
    return {
      times: Float64Array.from(filmed, ({ t }) => (t - videoAnchorMs) / 1000),
      points: drawingPoints(filmed),
      // shortcut: mirroring checked on Android front videos only; check an iPhone front video before iOS ships.
      mirrored: camera.mirrored,
      frameAspect: camera.width / camera.height,
    };
  });
}

const read = fromPromise<ReplayTakes, string>(async ({ input: setId, signal }) => {
  const file = traceOf(setId);
  if (!file) return [];
  const bytes = await file.bytes();
  return signal.aborted ? [] : replayTakes(decodeTrace(bytes));
});

export const replayTrace = setup<
  { setId: string | null; takes: ReplayTakes },
  { type: 'show'; setId: string },
  { read: typeof read }
>({ actors: { read } }).createMachine({
  context: { setId: null, takes: [] },
  on: {
    show: {
      guard: ({ context, event }) => event.setId !== context.setId,
      target: '.reading',
      actions: assign({ setId: ({ event }) => event.setId, takes: [] }),
    },
  },
  initial: 'idle',
  states: {
    idle: {},
    reading: {
      invoke: {
        src: 'read',
        input: ({ event }) => event.setId,
        onDone: { target: 'idle', actions: assign({ takes: ({ event }) => event.output }) },
        onError: {
          target: 'idle',
          actions: ({ event }) => warn('replay', 'could not read the pose trace', event.error),
        },
      },
    },
  },
});
