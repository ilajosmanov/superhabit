import { SIDE } from 'reprepgo-pose/joints';

import { distance, dot, gravity, length, reject, seen, sub } from '@/exercises/body/geometry';
import type { Measure } from './measure';

const FAR_VISIBILITY = 0.1;
// shortcut: a guess (a lunge's back heel lifts a little, a knee lift raises the foot a third of a leg);
// check it on device clips of knee lifts.
const LIFTED = 0.25;

export function spread(way: 'forward' | 'sideways'): Measure {
  return {
    parts: ['feet'],
    range: [0, 3],
    read: (pose, side) => {
      const down = gravity(pose);
      const near = SIDE[side];
      const far = SIDE[side === 'left' ? 'right' : 'left'];
      if (!down || ![near.hip, near.knee, near.ankle].every((i) => seen(pose, i))) return null;
      if (![far.hip, far.ankle].every((i) => seen(pose, i, FAR_VISIBILITY))) return null;
      const w = pose.worldLandmarks;
      const hips = reject(sub(w[far.hip], w[near.hip]), down);
      const feet = reject(sub(w[far.ankle], w[near.ankle]), down);
      const apart =
        way === 'sideways' ? Math.abs(dot(feet, hips)) / length(hips) : length(reject(feet, hips));
      const leg = distance(w[near.hip], w[near.knee]) + distance(w[near.knee], w[near.ankle]);
      const value =
        Math.abs(dot(sub(w[far.ankle], w[near.ankle]), down)) > LIFTED * leg ? 0 : apart / leg;
      return Number.isFinite(value) ? { value, joints: [near.ankle, near.hip, far.ankle] } : null;
    },
  };
}
