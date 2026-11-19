import { SIDE } from 'reprepgo-pose/joints';

import { lift, seen, type Joints } from '@/exercises/body/geometry';
import type { Measure } from './measure';

const SEGMENTS = {
  thigh: { ends: ['hip', 'knee', 'ankle'], parts: ['hips'], sign: 1 },
  torso: { ends: ['shoulder', 'hip', 'knee'], parts: ['head', 'hips'], sign: 1 },
  hips: { ends: ['shoulder', 'hip', 'knee'], parts: ['head', 'hips'], sign: -1 },
} as const;

export type Segment = keyof typeof SEGMENTS;

export function elevation(segment: Segment): Measure {
  const { ends, parts, sign } = SEGMENTS[segment];
  return {
    parts,
    range: [-90, 90],
    read: (pose, side) => {
      const j = SIDE[side];
      const joints: Joints = [j[ends[0]], j[ends[1]], j[ends[2]]];
      if (!joints.every((i) => seen(pose, i))) return null;
      const up = lift(pose, pose.worldLandmarks[joints[1]], pose.worldLandmarks[joints[0]]);
      return up !== null && Number.isFinite(up) ? { value: sign * up, joints } : null;
    },
  };
}
