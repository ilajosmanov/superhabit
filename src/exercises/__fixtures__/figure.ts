import type { PoseLandmark } from 'reprepgo-pose';

import type { Pose } from '@/exercises/body/geometry';

type Point = readonly [x: number, y: number, z?: number];

export function figure(points: Record<number, Point>, hidden: readonly number[] = []): Pose {
  const world = Array.from({ length: 33 }, (): PoseLandmark => ({
    x: 0,
    y: 0,
    z: 0,
    visibility: 0.9,
  }));
  for (const [i, [x, y, z = 0]] of Object.entries(points)) world[+i] = { x, y, z, visibility: 0.9 };
  const image = world.map(({ x, y }, i): PoseLandmark => ({
    x: 0.5 + x / 4,
    y: 0.5 + y / 4,
    z: 0,
    visibility: hidden.includes(i) ? 0.05 : 0.9,
  }));
  return { landmarks: image, worldLandmarks: world };
}
