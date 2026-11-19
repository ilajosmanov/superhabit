export const ring = (x: number, y: number, r: number) => {
  const k = r * 0.5523;
  return `M${x - r} ${y}C${x - r} ${y - k} ${x - k} ${y - r} ${x} ${y - r}S${x + r} ${y - k} ${x + r} ${y}S${x + k} ${y + r} ${x} ${y + r}S${x - r} ${y + k} ${x - r} ${y}Z`;
};

export type Pose = { head: readonly [number, number]; body: string };
export const HEAD = 2.6;

export const SCENE_SQUAT: Pose = { head: [16, 6], body: 'M15 9L12 17L21 18L20 26M14 11.5L24 12' };
export const SCENE_STANDING: Pose = {
  head: [17, 4],
  body: 'M16.5 7L16 16L17.5 21L17 26M16.2 9.5L24 11',
};
const FLOOR = 'M6 26h20';
const SQUAT: Pose = { head: SCENE_SQUAT.head, body: SCENE_SQUAT.body + FLOOR };
const STANDING: Pose = { head: SCENE_STANDING.head, body: SCENE_STANDING.body + FLOOR };

export const EXERCISE = {
  squat: { pose: SQUAT, rep: STANDING },
  'side-squat': { pose: SQUAT, rep: STANDING },
  pushup: {
    pose: { head: [26, 12], body: 'M23 15L5 22M21 15.8L21.3 20.4L21.6 25M3 26h26' },
    rep: { head: [26.4, 19.8], body: 'M23 21.3L5 22.8M21 21.8L17.6 21.4L21.6 25M3 26h26' },
  },
  plank: { pose: { head: [27, 17], body: 'M24 19.5 4 22M21 20v6h5M3 26h26' } },
  situp: {
    pose: { head: [12, 9], body: 'M13 12L17 22L23 17L27 26M3 26h26' },
    rep: { head: [5.4, 23.2], body: 'M8.4 24L17 24.2L23 17L27 26M3 26h26' },
  },
  'glute-bridge': {
    pose: { head: [5, 22], body: 'M7.5 23L16 16L22 20L22 26M3 26h26' },
    rep: { head: [5, 22.6], body: 'M7.5 23.6L15 24L21 18.5L22 26M3 26h26' },
  },
  'jumping-jack': {
    pose: { head: [16, 5], body: 'M16 8L16 18M16 10L9 4M16 10L23 4M16 18L10 27M16 18L22 27' },
    rep: { head: [16, 5], body: 'M16 8L16 18M16 10L13 17M16 10L19 17M16 18L15 27M16 18L17 27' },
  },
  lunge: {
    pose: { head: [16, 5], body: 'M16 8L16 17M16 17L22 20L22 26M16 17L10 22L7 26M3 26h26' },
    rep: { head: [16, 3], body: 'M16 6L16 15M16 15L17.5 20.5L17 26M16 15L14.5 20.5L15 26M3 26h26' },
  },
  'wall-sit': {
    pose: { head: [11, 7], body: 'M11 10v7M11 17h9M20 17v9M11 12l5 3M7 4v22M7 26h19' },
  },
  'side-plank': { pose: { head: [6, 12], body: 'M8 15l19 10.5M9 16v10M11 16.5 13 8M3 26h26' } },
  'leg-raise': {
    pose: { head: [5, 23], body: 'M8 24L17 24M17 24L20.4 13.5M3 26h26' },
    mid: { head: [5, 23], body: 'M8 24L17 24M17 24L26.1 17.8M3 26h26' },
    rep: { head: [5, 23], body: 'M8 24L17 24M17 24L28 24.6M3 26h26' },
  },
  burpee: {
    pose: { head: [16.5, 5], body: 'M16.5 8L17 26M16.4 9.5L16.8 14L17 18M3 26h26' },
    rep: { head: [26, 12], body: 'M23 15L5 22M21 15.8L21.3 20.4L21.6 25M3 26h26' },
  },
} satisfies Record<string, { pose: Pose; rep?: Pose; mid?: Pose }>;
export type ExerciseKey = keyof typeof EXERCISE;

export const still = ({ head: [x, y], body }: Pose) => ring(x, y, HEAD) + body;

export const CAMERA_SCENE = {
  view: 'M28 70 321 149 28 210Z',
  edges: 'M321 149 28 70M321 149 28 210',
  room: 'M10 210H348M330 30V210',
  phone: {
    x: -10,
    y: -74,
    width: 20,
    height: 74,
    rx: 5,
    transform: 'translate(298 209) rotate(25)',
  },
  lens: { cx: 321, cy: 149, r: 3.5 },
  figure: 'translate(40 101) scale(4.2)',
} as const;
