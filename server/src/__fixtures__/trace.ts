import { encodeTrace, type TraceInfo } from '../../../src/storage/trace-file';

export const trace = (setId: string, consents = ['traces@1'], asked = true, frames = 1) => {
  const info: TraceInfo = {
    exercise: 'squat',
    setId,
    counterVersion: '1.0.0',
    device: { model: 'Pixel 9', os: 'Android 17' },
    camera: null,
    takes: [],
    consent: consents,
    asked,
    counted: { reps: 1 },
    labels: {},
  };
  let seed = 1;
  const jitter = () => (frames > 1 ? (seed = (seed * 48271) % 2147483647) / 2147483647 : 0);
  return encodeTrace(
    info,
    Array.from({ length: frames }, (_, i) => ({
      t: i * 33,
      landmarks: Array.from(
        { length: 33 },
        (_, j) => [0.3 + j / 100 + jitter(), 0.5 + jitter(), jitter(), 0.9] as const,
      ),
      world: Array.from({ length: 33 }, (_, j) => [j / 100 + jitter(), jitter(), 0, 0.9] as const),
      presence: Array.from({ length: 33 }, jitter),
      down: [0, 1, 0],
      phase: null,
      waiting: null,
      inferenceMs: null,
      brightness: null,
    })),
  );
};
