import { assert, expect, it, vi } from 'vite-plus/test';
import { createActor } from 'xstate';

import { encodeTrace, type RecordedFrame, type TraceInfo } from '@/storage/trace-file';
import { replayTrace, type ReplayTake } from './replay-trace';

const stored = vi.hoisted(() => new Map<string, Uint8Array>());
vi.mock('@/storage/set-files', () => ({
  traceOf: (setId: string) => {
    const bytes = stored.get(setId);
    return bytes ? { bytes: async () => bytes } : null;
  },
}));

const info: TraceInfo = {
  exercise: 'squat',
  setId: 'set',
  counterVersion: '1.1.0',
  camera: {
    facing: 'front',
    fps: 30,
    width: 480,
    height: 640,
    rotation: 90,
    mirrored: true,
    fieldOfView: null,
  },
  device: null,
  takes: [{ startMs: 0, endMs: 1000, videoAnchorMs: 0 }],
  consent: [],
  counted: {},
  labels: {},
  asked: true,
};

const frame = (t: number, x: number, more: { y?: number; visibility?: number } = {}) => {
  const point = [x, more.y ?? 0.25, 0, more.visibility ?? 0.9] as const;
  return {
    t,
    landmarks: Array.from({ length: 33 }, () => point),
    world: Array.from({ length: 33 }, () => point),
    phase: null,
    waiting: null,
    inferenceMs: null,
    brightness: null,
  } satisfies RecordedFrame;
};

async function show(setId: string) {
  const actor = createActor(replayTrace).start();
  actor.send({ type: 'show', setId });
  await vi.waitFor(() => expect(actor.getSnapshot().value).toBe('idle'));
  return actor.getSnapshot().context.takes;
}

const store = (setId: string, frames: RecordedFrame[], changes: Partial<TraceInfo> = {}) =>
  stored.set(setId, encodeTrace({ ...info, ...changes, setId }, frames));

async function record(frames: RecordedFrame[], changes: Partial<TraceInfo> = {}) {
  const setId = `set-${stored.size}`;
  store(setId, frames, changes);
  const [take] = await show(setId);
  return take;
}

const xs = (take: ReplayTake, joint = 0) =>
  Array.from(take.times, (_, i) => take.points[i * 66 + joint * 2]);

it('times each pose from the first frame of its own video, take by take', async () => {
  const frames = [0, 400, 500, 600, 1000, 1100, 1200, 1800].map((t) => frame(t, 0.5));
  store('two', frames, {
    takes: [
      { startMs: 0, endMs: 600, videoAnchorMs: 450 },
      { startMs: 1000, endMs: 1600, videoAnchorMs: 1100 },
    ],
  });
  const takes = await show('two');
  expect(takes.map((take) => take && [...take.times])).toEqual([
    [0.05, 0.15],
    [0, 0.1],
  ]);
  expect(takes[0]).toMatchObject({ mirrored: true, frameAspect: 3 / 4 });
});

it('draws only the joints the live skeleton would: seen well enough and inside the frame', async () => {
  const take = await record([
    frame(0, 0.5),
    frame(33, 1.2),
    frame(66, 0.5, { visibility: 0.3 }),
    frame(100, 0.5, { y: -0.1 }),
  ]);
  assert(take);
  expect(xs(take)).toEqual([0.5, NaN, NaN, NaN]);
});

it('takes out small jitter and keeps a fast motion where and as high as it was', async () => {
  const path = [
    0.4, 0.41, 0.4, 0.41, 0.4, 0.41, 0.4, 0.7, 0.81, 0.7, 0.4, 0.41, 0.4, 0.41, 0.4, 0.41, 0.4,
  ];
  const take = await record(path.map((x, i) => frame(i * 33, x)));
  assert(take);
  const drawn = xs(take);
  expect(drawn[2]).toBeGreaterThan(0.402);
  expect(drawn[3]).toBeLessThan(0.408);
  expect(drawn[7]).toBeCloseTo(drawn[9], 6);
  expect(drawn.indexOf(Math.max(...drawn))).toBe(8);
  expect(drawn[8]).toBeGreaterThan(0.797);
});

it('starts smoothing afresh after tracking was lost, rather than gliding across the gap', async () => {
  const lost = { ...frame(66, 0), landmarks: [], world: [] };
  const take = await record([
    frame(0, 0.3),
    frame(33, 0.3),
    lost,
    frame(100, 0.7),
    frame(133, 0.7),
  ]);
  assert(take);
  const near = (x: number) => expect.closeTo(x, 6);
  expect(xs(take)).toEqual([near(0.3), near(0.3), NaN, near(0.7), near(0.7)]);
});

const standing = (t: number, noseBelowHips: number) => ({
  ...frame(t, 0.5),
  world: Array.from({ length: 33 }, (_, j) => [0, j === 0 ? noseBelowHips : 0, 0, 0.9] as const),
  down: [0, 1, 0] as const,
});

it('draws nothing while the tracker holds the body upside down, and draws once it finds the person again', async () => {
  const take = await record([
    standing(0, 0.5),
    standing(33, 0.5),
    standing(66, 0.2),
    standing(400, -0.6),
    standing(433, -0.6),
  ]);
  assert(take);
  const near = (x: number) => expect.closeTo(x, 6);
  expect(xs(take)).toEqual([NaN, NaN, NaN, near(0.5), near(0.5)]);
});

it('keeps drawing a body that goes head-down for a moment, as in a burpee', async () => {
  const take = await record(
    Array.from({ length: 9 }, (_, i) => standing(i * 33, i === 4 || i === 5 ? 0.5 : -0.6)),
  );
  assert(take);
  expect(xs(take).every((x) => Math.abs(x - 0.5) < 1e-6)).toBe(true);
});

it('gives no skeleton to a take whose video was never anchored, or a set with no trace', async () => {
  expect(
    await record([frame(0, 0.5)], { takes: [{ startMs: 0, endMs: 10, videoAnchorMs: null }] }),
  ).toBeNull();
  expect(await record([frame(0, 0.5)], { camera: null })).toBeNull();
  expect(await show('never-traced')).toEqual([]);
});

it('keeps the set shown last when the viewer moves on before the first one is read', async () => {
  store('first', [frame(0, 0.2)]);
  store('second', [frame(0, 0.8)]);
  const actor = createActor(replayTrace).start();
  actor.send({ type: 'show', setId: 'first' });
  actor.send({ type: 'show', setId: 'second' });
  await vi.waitFor(() => expect(actor.getSnapshot().value).toBe('idle'));
  const { setId, takes } = actor.getSnapshot().context;
  expect(setId).toBe('second');
  assert(takes[0]);
  expect(takes[0].points[0]).toBeCloseTo(0.8, 6);
});
