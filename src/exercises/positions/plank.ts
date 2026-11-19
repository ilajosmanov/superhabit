import { SIDE } from 'reprepgo-pose/joints';

import {
  angle,
  bestSide,
  dot,
  gravity,
  length,
  pictured,
  reject,
  rise,
  seen,
  sub,
  type Joints,
  type Pose,
  type Side,
} from '@/exercises/body/geometry';
import type { Position } from './position';

export type PlankSample = {
  reach: number;
  hip: number;
  knee: number;
  kneeHeight: number;
  drop: number;
  rise: number;
  joints: Joints;
  side: Side;
};

const MIN_VISIBILITY = 0.1;
const FAR_KNEE_VISIBILITY = 0.6;
const REACH_MIN = 40;
const REACH_MAX = 155;
const RISE_MAX = 45;
const HIP_MIN = 0.85;
const KNEE_MAX = 0.13;
const KNEE_HEIGHT_MIN = 0.3;
const SAG_MAX = 0.08;
const PIKE_MAX = 0.08;
// shortcut: no clip is turned past 30°, so 45 is from projection geometry; record one and re-tune.
const TURN_MAX = 45;

export function measurePlank(pose: Pose): PlankSample | null {
  const down = gravity(pose);
  if (!down) return null;
  const side = bestSide(pose, (j) => Object.values(j), MIN_VISIBILITY);
  if (!side) return null;
  const { shoulder: s, elbow: e, wrist: w, hip: h, knee: k, ankle: a } = SIDE[side];
  const far = SIDE[side === 'left' ? 'right' : 'left'];
  const world = pose.worldLandmarks;
  const forearm = length(sub(world[e], world[w]));
  const height = (i: number) => -dot(sub(world[i], world[w]), down) / forearm;
  const below = (from: number, mid: number, to: number) => {
    const [p, q, r] = [from, mid, to].map((i) => pictured(pose, i));
    if (!p || !q || !r) return NaN;
    const line = sub(p, r);
    const off = reject(sub(q, r), line);
    return (Math.sign(dot(off, { ...down, z: 0 })) * length(off)) / length(line);
  };
  const body = sub(world[s], world[a]);
  if (Math.abs(body.z) > length(body) * Math.sin((TURN_MAX * Math.PI) / 180)) return null;
  const farKnee =
    seen(pose, far.knee, FAR_KNEE_VISIBILITY) &&
    seen(pose, far.hip, MIN_VISIBILITY) &&
    seen(pose, far.ankle, MIN_VISIBILITY) &&
    Number.isFinite(below(far.hip, far.knee, far.ankle));
  const sample = {
    reach: angle(world[h], world[s], world[w]),
    hip: height(h),
    knee: Math.max(below(h, k, a), farKnee ? below(far.hip, far.knee, far.ankle) : -Infinity),
    kneeHeight: Math.min(height(k), farKnee ? height(far.knee) : Infinity),
    drop: below(s, h, a),
    rise: rise(pose, world[a], world[s]) ?? NaN,
  };
  if (!Object.values(sample).every(Number.isFinite)) return null;
  return { ...sample, joints: [s, h, a], side };
}

export const plankPosition: Position<PlankSample> = {
  ready: 'Get into a plank',
  lost: 'Back into your plank',
  parts: ['head', 'hands', 'hips', 'feet'],
  read: measurePlank,
  setup: (m) => {
    if (m.reach < REACH_MIN || m.reach > REACH_MAX) return 'Get into a plank';
    if (m.rise > RISE_MAX) return 'Get down into a plank';
    if (m.hip < HIP_MIN) return m.drop < SAG_MAX ? 'Get into a plank' : null;
    return m.knee > KNEE_MAX && m.kneeHeight < KNEE_HEIGHT_MIN ? 'Knees off the floor' : null;
  },
  form: (m) => (m.drop > SAG_MAX || m.drop < -PIKE_MAX ? 'Keep your body straight' : null),
};
