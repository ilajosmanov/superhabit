import { SIDE } from 'reprepgo-pose/joints';

import {
  bestSide,
  lift,
  rise,
  seen,
  type Joints,
  type Pose,
  type Side,
} from '@/exercises/body/geometry';
import type { Position } from './position';

export type StandingSample = {
  rise: number;
  torso: number | null;
  joints: Joints;
  side: Side;
};

const RISE_MIN = 60;
const TORSO_MIN = 65;

function measureStanding(pose: Pose): StandingSample | null {
  const side = bestSide(pose, (j) => [j.hip, j.knee, j.ankle]);
  if (!side) return null;
  const { hip: h, knee: k, ankle: a } = SIDE[side];
  const w = pose.worldLandmarks;
  const up = rise(pose, w[a], w[h]);
  const shown = [SIDE[side], SIDE[side === 'left' ? 'right' : 'left']].find((j) =>
    seen(pose, j.shoulder),
  );
  const torso = shown ? lift(pose, w[shown.hip], w[shown.shoulder]) : null;
  if (up === null || !Number.isFinite(up)) return null;
  return {
    rise: up,
    torso: torso !== null && Number.isFinite(torso) ? torso : null,
    joints: [h, k, a],
    side,
  };
}

export const standingPosition: Position<StandingSample> = {
  ready: 'Stand tall',
  lost: 'Back on your feet',
  parts: ['head', 'hips', 'feet'],
  read: measureStanding,
  setup: (m) => (m.rise < RISE_MIN ? 'Stand tall' : null),
  form: () => null,
};

export const uprightPosition: Position<StandingSample> = {
  ...standingPosition,
  form: (m) => (m.torso === null || m.torso < TORSO_MIN ? 'Keep your torso upright' : null),
};
