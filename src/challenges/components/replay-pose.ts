import type { SkPoint } from '@shopify/react-native-skia';

import { JOINTS } from '@/components/skeleton';
import type { ReplayTake } from '@/challenges/replay-trace';

export type Box = { videoAspect: number; width: number; height: number };

const BLEND_S = 0.1;
const NEAREST_S = 0.1;

function place(x: number, y: number, { mirrored, frameAspect }: ReplayTake, box: Box) {
  'worklet';
  const u = mirrored ? 1 - x : x;
  // shortcut: the shared centre crop is measured on S25 front videos only, recalibrate it before back-camera or iOS replays ship.
  const width = Math.min(1, box.videoAspect / frameAspect);
  const height = Math.min(1, frameAspect / box.videoAspect);
  return {
    x: ((u - (1 - width) / 2) / width) * box.width,
    y: ((y - (1 - height) / 2) / height) * box.height,
  };
}

function joint(points: Float32Array, frame: number, j: number) {
  'worklet';
  const at = (frame * JOINTS + j) * 2;
  return Number.isNaN(points[at]) ? null : { x: points[at], y: points[at + 1] };
}

export function poseAt(take: ReplayTake, time: number, box: Box): (SkPoint | null)[] {
  'worklet';
  const { times, points } = take;
  let lo = 0;
  let hi = times.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (times[mid] <= time) lo = mid + 1;
    else hi = mid;
  }
  const before = lo - 1;
  const after = lo;
  const from = before >= 0 ? times[before] : -Infinity;
  const to = after < times.length ? times[after] : Infinity;
  const blend = to - from <= BLEND_S;
  const nearer = time - from <= to - time ? before : after;
  if (!blend && !(Math.abs(times[nearer] - time) <= NEAREST_S)) return [];
  const first = blend ? before : nearer;
  const second = blend ? after : nearer;
  const w = blend && to > from ? (time - from) / (to - from) : 0;
  return Array.from({ length: JOINTS }, (_, j) => {
    const a = joint(points, first, j);
    const b = joint(points, second, j);
    const p = a && b ? { x: a.x + (b.x - a.x) * w, y: a.y + (b.y - a.y) * w } : w < 0.5 ? a : b;
    return p && place(p.x, p.y, take, box);
  });
}
