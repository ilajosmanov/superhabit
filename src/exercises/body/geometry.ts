import type { PoseDetection, PoseLandmark } from 'reprepgo-pose';
import { Joint, SIDE } from 'reprepgo-pose/joints';

export type Pose = Pick<PoseDetection, 'landmarks' | 'worldLandmarks' | 'down'> &
  Partial<Pick<PoseDetection, 'frameWidth' | 'frameHeight'>>;

export type Joints = readonly [number, number, number];

export const STRAIGHT = 180;

export const MIN_VISIBILITY = 0.5;

export type Vec = { x: number; y: number; z: number };
export const sub = (a: Vec, b: Vec): Vec => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
export const add = (a: Vec, b: Vec): Vec => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z });
export const scale = (v: Vec, k: number): Vec => ({ x: v.x * k, y: v.y * k, z: v.z * k });
export const dot = (a: Vec, b: Vec) => a.x * b.x + a.y * b.y + a.z * b.z;
export const length = (v: Vec) => Math.hypot(v.x, v.y, v.z);
export const distance = (a: Vec, b: Vec) => length(sub(a, b));
export const mid = (a: Vec, b: Vec) => scale(add(a, b), 1 / 2);
export const reject = (v: Vec, along: Vec) =>
  sub(v, scale(along, dot(v, along) / length(along) ** 2));
export const degrees = (radians: number) => (radians * STRAIGHT) / Math.PI;

export const between = (u: Vec, v: Vec) =>
  degrees(Math.acos(Math.min(1, Math.max(-1, dot(u, v) / (length(u) * length(v))))));

export const angle = (a: Vec, b: Vec, c: Vec) => between(sub(a, b), sub(c, b));

export const pictured = (pose: Pose, i: number): Vec | null => {
  const point = pose.landmarks[i];
  if (!point || !pose.frameWidth || !pose.frameHeight) return null;
  return { x: (point.x * pose.frameWidth) / pose.frameHeight, y: point.y, z: 0 };
};

export const gravity = ({ down }: Pose): Vec | null =>
  down && [down.x, down.y, down.z].every(Number.isFinite) && Math.abs(length(down) - 1) < 0.01
    ? down
    : null;

export const lift = (pose: Pose, from: Vec, to: Vec) => {
  const down = gravity(pose);
  return down ? between(sub(to, from), down) - 90 : null;
};

export const rise = (pose: Pose, from: Vec, to: Vec) => {
  const up = lift(pose, from, to);
  return up === null ? null : Math.abs(up);
};

// shortcut: measured on one adult; lower it if a child's or a small adult's clips fall under.
const MIN_TRUNK = 0.25;

export function credible({ worldLandmarks: world }: Pose) {
  const [ls, rs, lh, rh] = [
    Joint.LEFT_SHOULDER,
    Joint.RIGHT_SHOULDER,
    Joint.LEFT_HIP,
    Joint.RIGHT_HIP,
  ].map((i) => world[i]);
  if (!ls || !rs || !lh || !rh) return false;
  return distance(mid(ls, rs), mid(lh, rh)) >= MIN_TRUNK;
}

export const inFrameWithVisibility = (p: PoseLandmark | undefined, minVisibility: number) =>
  !!p && p.visibility >= minVisibility && p.x > 0 && p.x < 1 && p.y > 0 && p.y < 1;

export const inFrame = (p: PoseLandmark | undefined) => inFrameWithVisibility(p, MIN_VISIBILITY);

export const seen = (pose: Pose, i: number, minVisibility = MIN_VISIBILITY) =>
  inFrameWithVisibility(pose.landmarks[i], minVisibility) && !!pose.worldLandmarks[i];

export type Side = keyof typeof SIDE;
export type SideJoints = (typeof SIDE)[Side];

export function bestSide(
  pose: Pose,
  pick: (side: SideJoints) => readonly number[],
  minVisibility = MIN_VISIBILITY,
): Side | null {
  const visibility = (side: Side) => {
    const joints = pick(SIDE[side]);
    return joints.every((i) => seen(pose, i, minVisibility))
      ? Math.min(...joints.map((i) => pose.landmarks[i].visibility))
      : null;
  };
  const left = visibility('left');
  const right = visibility('right');
  if (right === null) return left === null ? null : 'left';
  return left === null || right > left ? 'right' : 'left';
}

export const BODY_PARTS = ['head', 'hands', 'hips', 'feet'] as const;
export type BodyPart = (typeof BODY_PARTS)[number];

const PART_JOINTS: Record<BodyPart, readonly number[]> = {
  head: [Joint.NOSE, Joint.LEFT_SHOULDER, Joint.RIGHT_SHOULDER],
  hands: [Joint.LEFT_WRIST, Joint.RIGHT_WRIST],
  hips: [Joint.LEFT_HIP, Joint.RIGHT_HIP],
  feet: [Joint.LEFT_ANKLE, Joint.RIGHT_ANKLE],
};

export const outOfFrame = (landmarks: Pose['landmarks'], parts: readonly BodyPart[]) =>
  parts.filter((part) => !PART_JOINTS[part].some((i) => inFrame(landmarks[i])));
