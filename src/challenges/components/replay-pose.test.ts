import { assert, describe, expect, it, vi } from 'vite-plus/test';
import { readFileSync } from 'node:fs';
import { createActor } from 'xstate';

import { Joint } from 'reprepgo-pose/joints';

import { poseAt } from './replay-pose';
import { JOINTS } from '@/components/skeleton';
import { traceFiles } from '@/exercises/__fixtures__/replay';
import { replayTrace, type ReplayTake } from '@/challenges/replay-trace';

const squat = traceFiles('device').find((path) => path.endsWith('squat-1795219838000.sht'));
vi.mock('@/storage/set-files', () => ({
  traceOf: () => (squat ? { bytes: async () => readFileSync(squat) } : null),
}));

const box = { videoAspect: 2, width: 200, height: 100 };
const near = (x: number, y: number) => ({ x: expect.closeTo(x), y: expect.closeTo(y) });
const KNEE = Joint.LEFT_KNEE;

function take(knees: readonly ([number, number] | null)[], times: number[]): ReplayTake {
  const points = new Float32Array(knees.length * JOINTS * 2).fill(NaN);
  knees.forEach((knee, f) => knee && points.set(knee, (f * JOINTS + KNEE) * 2));
  return { times: new Float64Array(times), points, mirrored: false, frameAspect: 2 };
}

it('blends the two pose frames around the time, in picture pixels', () => {
  const t = take(
    [
      [0.1, 0.5],
      [0.3, 0.7],
      [0.5, 0.9],
    ],
    [0, 0.1, 0.2],
  );
  expect(poseAt(t, 0.125, box)[KNEE]).toEqual(near(70, 75));
  expect(poseAt(t, 0.2, box)[KNEE]).toEqual(near(100, 90));
});

it("places the pose on the shown video: mirrored, and cropped to a wider video's middle", () => {
  const square = { ...take([[0.25, 0.3]], [0]), mirrored: true, frameAspect: 1 };
  expect(poseAt(square, 0, box)[KNEE]).toEqual(near(150, 10));
  expect(poseAt(square, 0, { ...box, videoAspect: 1 })[KNEE]).toEqual(near(150, 30));
});

it('takes the nearer frame when the other lost the joint', () => {
  const t = take([[0.1, 0.5], null], [0, 0.1]);
  expect(poseAt(t, 0.03, box)[KNEE]).toEqual(near(20, 50));
  expect(poseAt(t, 0.07, box)[KNEE]).toBeNull();
});

it('never blends across a tracking gap: the edge pose alone near it, nothing inside it', () => {
  const t = take(
    [
      [0.1, 0.5],
      [0.5, 0.9],
    ],
    [0.1, 1],
  );
  expect(poseAt(t, 0.15, box)[KNEE]).toEqual(near(20, 50));
  expect(poseAt(t, 0.25, box)).toEqual([]);
  expect(poseAt(t, 0.95, box)[KNEE]).toEqual(near(100, 90));
  expect(poseAt(t, 1.5, box)).toEqual([]);
});

describe.skipIf(!squat)('a squat filmed on a phone', () => {
  it('has a pose for the whole video, and none after the take ends', async () => {
    const actor = createActor(replayTrace).start();
    actor.send({ type: 'show', setId: 'squat' });
    await vi.waitFor(() => expect(actor.getSnapshot().value).toBe('idle'));
    const [take] = actor.getSnapshot().context.takes;
    assert(take);
    const box = { videoAspect: 9 / 16, width: 360, height: 640 };
    expect(take.times.at(-1)).toBeCloseTo(11.0, 2);
    const moments = Array.from({ length: 220 }, (_, i) => i * 0.05);
    expect(moments.filter((t) => poseAt(take, t, box).every((p) => p === null))).toEqual([]);
    expect(poseAt(take, 11.3, box)).toEqual([]);
  });
});
