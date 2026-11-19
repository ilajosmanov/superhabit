import { SIDE } from 'reprepgo-pose/joints';

import {
  angle,
  dot,
  gravity,
  length,
  mid,
  reject,
  rise,
  seen,
  sub,
  type Joints,
  type Pose,
  type Vec,
} from '@/exercises/body/geometry';
import type { Position } from './position';

export type SidePlankSample = {
  reach: number;
  lying: number;
  stack: number;
  knees: number;
  body: number;
  hips: number;
  joints: Joints;
};

const MIN_VISIBILITY = 0.1;
const REACH_MIN = 40;
const REACH_MAX = 155;
const LYING_MIN = 50;
const STACK_MIN = 0.35;
const KNEES_MIN = 150;
const BODY_MIN = 150;
// shortcut: thresholds from drawn poses, no side plank clips with gravity yet; tune on device sets.
const HIPS_DOWN = 0.25;
const HIPS_MIN = 0.4;

const span = (a: Vec, b: Vec) => Math.hypot(a.x - b.x, a.y - b.y);

export function measureSidePlank(pose: Pose): SidePlankSample | null {
  const down = gravity(pose);
  const { left, right } = SIDE;
  const core = [left, right].flatMap((j) => [j.shoulder, j.hip, j.knee, j.ankle]);
  if (!down || !core.every((i) => seen(pose, i, MIN_VISIBILITY))) return null;
  const w = pose.worldLandmarks;
  const image = pose.landmarks;
  const [low, high] =
    dot(sub(w[left.shoulder], w[right.shoulder]), down) > 0 ? [left, right] : [right, left];
  if (!seen(pose, low.elbow, MIN_VISIBILITY)) return null;
  const shoulder = mid(w[low.shoulder], w[high.shoulder]);
  const hip = mid(w[low.hip], w[high.hip]);
  const knee = mid(w[low.knee], w[high.knee]);
  const ankle = mid(w[low.ankle], w[high.ankle]);
  const up = reject(sub(shoulder, ankle), sub(w[low.elbow], ankle));
  const shape = {
    reach: angle(w[low.hip], w[low.shoulder], w[low.elbow]),
    lying: 90 - (rise(pose, ankle, shoulder) ?? NaN),
    stack:
      span(image[high.shoulder], image[low.shoulder]) /
      span(mid(image[high.shoulder], image[low.shoulder]), mid(image[high.hip], image[low.hip])),
    knees: angle(hip, knee, ankle),
    body: angle(shoulder, hip, ankle),
    hips: dot(sub(hip, ankle), up) / length(up) ** 2,
  };
  const joints: Joints = [low.shoulder, low.hip, low.ankle];
  return Object.values(shape).every(Number.isFinite) ? { ...shape, joints } : null;
}

export const sidePlankPosition: Position<SidePlankSample> = {
  ready: 'Lie on your side, on one forearm',
  lost: 'Back into your side plank',
  parts: ['head', 'hips', 'feet'],
  read: measureSidePlank,
  setup: (m) => {
    if (m.lying < LYING_MIN) return 'Lie on your side, on one forearm';
    if (m.stack < STACK_MIN) return 'Turn onto your side, facing the phone';
    if (m.reach < REACH_MIN || m.reach > REACH_MAX) return 'Prop up on your forearm';
    if (m.knees < KNEES_MIN) return 'Straighten your legs';
    return m.hips < HIPS_DOWN ? 'Lift your hips' : null;
  },
  form: (m) => (m.body < BODY_MIN || m.hips < HIPS_MIN ? 'Lift your hips' : null),
};
