import { SIDE } from 'reprepgo-pose/joints';

import {
  bestSide,
  distance,
  dot,
  gravity,
  lift,
  seen,
  sub,
  type Joints,
  type Pose,
  type Side,
} from '@/exercises/body/geometry';
import type { Position } from './position';

export type SeatedSample = {
  thigh: number;
  shin: number;
  torso: number;
  knees: number | null;
  joints: Joints;
  side: Side;
};

// shortcut: no clip yet of a squat held off the wall, a held
// lunge or a chair; record them before trusting those refusals.
const SHIN_MIN = 65;
const UPRIGHT_MIN = 65;
const OUT = 50;
const LEVEL = 35;
const KNEES_MAX = 0.4;

function measureSeated(pose: Pose): SeatedSample | null {
  const down = gravity(pose);
  const side = bestSide(pose, (j) => [j.shoulder, j.hip, j.knee, j.ankle]);
  if (!down || !side) return null;
  const { shoulder: s, hip: h, knee: k, ankle: a } = SIDE[side];
  const far = SIDE[side === 'left' ? 'right' : 'left'].knee;
  const w = pose.worldLandmarks;
  const up = (from: number, to: number) => lift(pose, w[from], w[to]) ?? NaN;
  const shape = { thigh: up(k, h), shin: up(a, k), torso: up(h, s) };
  if (!Object.values(shape).every(Number.isFinite)) return null;
  const knees = Math.abs(dot(sub(w[far], w[k]), down)) / distance(w[h], w[k]);
  const sample = { ...shape, knees: seen(pose, far) && Number.isFinite(knees) ? knees : null };
  return { ...sample, joints: [h, k, a], side };
}

export const inTheAirPosition: Position<SeatedSample> = {
  ready: 'Sit back against the wall',
  lost: 'Back into your wall sit',
  parts: ['head', 'hips', 'feet'],
  read: measureSeated,
  setup: (m) => {
    if (m.shin < SHIN_MIN) return 'Sit back against the wall';
    if (m.thigh > OUT) return 'Slide down until your thighs are level';
    if (m.thigh < -OUT) return 'Come up until your thighs are level';
    if (m.knees !== null && m.knees > KNEES_MAX) return 'Feet side by side';
    return m.torso < UPRIGHT_MIN ? 'Keep your back on the wall' : null;
  },
  form: (m) =>
    m.thigh > LEVEL
      ? 'Slide down until your thighs are level'
      : m.thigh < -LEVEL
        ? 'Come up until your thighs are level'
        : null,
};
