import type { PoseLandmark } from 'reprepgo-pose';
import { SIDE } from 'reprepgo-pose/joints';

import type { Pose } from '@/exercises/body/geometry';

type Plank = {
  elbow?: number;
  sag?: number;
  kneeling?: boolean;
  standing?: boolean;
  visible?: 'left' | 'right' | 'both';
};

const UPPER_ARM = 0.3;
const FOREARM = 0.28;

export const plank = ({
  elbow = 175,
  sag = 0,
  standing = false,
  kneeling = false,
  visible = 'left',
}: Plank): Pose => {
  const rad = Math.PI / 180;
  let shoulder: [number, number];
  let el: [number, number];
  let wrist: [number, number];
  let hip: [number, number];
  let ankle: [number, number] = [0, 0];
  let knee: [number, number] | undefined;
  if (standing) {
    shoulder = [0, -1.45];
    hip = [0, -0.9];
    el = [0, shoulder[1] + UPPER_ARM];
    const t = (180 - elbow) * rad;
    wrist = [el[0] + FOREARM * Math.sin(t), el[1] + FOREARM * Math.cos(t)];
  } else {
    wrist = [1.4, 0];
    const d = Math.sqrt(
      UPPER_ARM ** 2 + FOREARM ** 2 - 2 * UPPER_ARM * FOREARM * Math.cos(elbow * rad),
    );
    shoulder = [wrist[0], -d];
    const a = Math.acos(
      Math.min(1, (UPPER_ARM ** 2 + d ** 2 - FOREARM ** 2) / (2 * UPPER_ARM * d)),
    );
    el = [shoulder[0] - UPPER_ARM * Math.sin(a), shoulder[1] + UPPER_ARM * Math.cos(a)];
    const [mx, my] = [(shoulder[0] + ankle[0]) / 2, (shoulder[1] + ankle[1]) / 2];
    const half = Math.hypot(shoulder[0] - ankle[0], shoulder[1] - ankle[1]) / 2;
    const h = half * Math.tan((sag / 2) * rad);
    const [ux, uy] = [(shoulder[0] - ankle[0]) / (2 * half), (shoulder[1] - ankle[1]) / (2 * half)];
    hip = [mx - uy * h, my + ux * h];
    if (kneeling) {
      knee = [0.55, 0];
      hip = [(shoulder[0] + knee[0]) / 2, (shoulder[1] + knee[1]) / 2];
      ankle = [0.1, 0];
    }
  }

  const world = Array.from({ length: 33 }, (): PoseLandmark => ({
    x: 0,
    y: 0,
    z: 0,
    visibility: 0.9,
  }));
  const image = world.map((): PoseLandmark => ({ x: 0.5, y: 0.5, z: 0, visibility: 0.9 }));
  knee ??= [(hip[0] + ankle[0]) / 2, (hip[1] + ankle[1]) / 2];
  const joints = [shoulder, el, wrist, hip, knee, ankle];
  const sides = [
    { ids: Object.values(SIDE.left), z: 0, seen: visible !== 'right' },
    { ids: Object.values(SIDE.right), z: -0.36, seen: visible !== 'left' },
  ];
  for (const { ids, z, seen } of sides)
    ids.forEach((i, j) => {
      const [x, y] = joints[j];
      const visibility = seen ? 0.9 : 0.1;
      world[i] = { x, y, z, visibility };
      image[i] = { x: 0.2 + x * 0.3, y: 0.8 + y * 0.4, z: 0, visibility };
    });
  return {
    landmarks: image,
    worldLandmarks: world,
    down: { x: 0, y: 1, z: 0 },
    frameWidth: 640,
    frameHeight: 480,
  };
};
