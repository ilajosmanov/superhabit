import { SIDE } from 'reprepgo-pose/joints';

import {
  angle,
  bestSide,
  degrees,
  dot,
  gravity,
  length,
  seen,
  sub,
  type Joints,
  type Pose,
  type Side,
} from '@/exercises/body/geometry';
import type { Position } from './position';

export type BackSample = {
  torso: number;
  knee: number;
  hipOverAnkle: number;
  feet: number;
  hands: number | null;
  joints: Joints;
  side: Side;
};

const LYING_MAX = 20;
const HIPS_MAX = 0.3;
const UP = 45;
const HANDS_MIN = 0.5;
const BENT_MAX = 140;
const STRAIGHT_MIN = 115;
const FEET_MAX = 0.5;

function measureBack(pose: Pose): BackSample | null {
  const down = gravity(pose);
  if (!down) return null;
  const side = bestSide(pose, (j) => [j.shoulder, j.hip, j.knee, j.ankle]);
  if (!side) return null;
  const { shoulder: s, hip: h, knee: k, ankle: a } = SIDE[side];
  const world = pose.worldLandmarks;
  const trunk = length(sub(world[s], world[h]));
  const up = (i: number) => -dot(sub(world[i], world[h]), down) / trunk;
  const wrists = [SIDE.left.wrist, SIDE.right.wrist].filter((i) => seen(pose, i));
  const sample = {
    torso: degrees(Math.asin(Math.min(1, Math.max(-1, up(s))))),
    knee: angle(world[h], world[k], world[a]),
    hipOverAnkle: -up(a),
    feet: up(a) - up(s),
  };
  if (!Object.values(sample).every(Number.isFinite)) return null;
  const hands = wrists.length ? Math.min(...wrists.map(up)) : null;
  return { ...sample, hands, joints: [s, h, k], side };
}

const lying = (cue: string) => (m: BackSample) =>
  Math.abs(m.torso) > LYING_MAX || m.hipOverAnkle > HIPS_MAX ? cue : null;

export const kneesBentPosition: Position<BackSample> = {
  ready: 'Lie back, knees bent',
  lost: 'Lie back down',
  parts: ['head', 'hips', 'feet'],
  read: measureBack,
  setup: lying('Lie back, knees bent'),
  form: (m) => {
    if (m.knee > BENT_MAX) return 'Keep your knees bent';
    if (m.feet > FEET_MAX) return 'Keep your feet down';
    // shortcut: hands never seen pass; refuse instead if cheats turn up that hide both wrists.
    return m.torso > UP && m.hands !== null && m.hands < HANDS_MIN
      ? 'Hands behind your head'
      : null;
  },
};

export const legsStraightPosition: Position<BackSample> = {
  ready: 'Lie flat, legs straight',
  lost: 'Lie back down',
  parts: ['head', 'hips', 'feet'],
  read: measureBack,
  setup: lying('Lie flat, legs straight'),
  form: (m) =>
    m.knee < STRAIGHT_MIN
      ? 'Keep your legs straight'
      : Math.abs(m.torso) > LYING_MAX
        ? 'Keep your back on the floor'
        : null,
};
