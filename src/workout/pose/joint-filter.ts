import type { SkPoint } from '@shopify/react-native-skia';

import { smooth, type Smooth, type Tuning } from '@/exercises/body/smooth';

export type JointFilter = ({ x: Smooth; y: Smooth; since: number; seen: number } | null)[];

const PX: Tuning = { minCutoff: 1, beta: 0.05 };
const HOLD_S = 0.15;
const CONFIRM_S = 0.15;
const JUMP = 0.25;

export function filterJoints(
  prev: JointFilter | null,
  joints: readonly (SkPoint | null)[],
  tSec: number,
  diagonal: number,
): { state: JointFilter; points: (SkPoint | null)[] } {
  const state = joints.map((p, i): JointFilter[number] => {
    const last = prev?.[i] ?? null;
    if (!p) return last && tSec - last.seen <= HOLD_S ? last : null;
    const jumped = last && Math.hypot(p.x - last.x.x, p.y - last.y.x) > JUMP * diagonal;
    const from = last && !jumped ? last : undefined;
    return {
      x: smooth(from?.x, p.x, tSec, PX),
      y: smooth(from?.y, p.y, tSec, PX),
      since: from?.since ?? tSec,
      seen: tSec,
    };
  });
  const drawn = (j: JointFilter[number]) =>
    j && j.seen - j.since >= CONFIRM_S ? { x: j.x.x, y: j.y.x } : null;
  return { state, points: state.map(drawn) };
}
