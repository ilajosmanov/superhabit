export type Smooth = { x: number; dx: number; hz: number; t: number };

const HZ = 15;
const MIN_CUTOFF = 1;
const BETA = 0.01;
const D_CUTOFF = 1;

const alpha = (hz: number, cutoff: number) => 1 / (1 + 1 / (2 * Math.PI * cutoff) / (1 / hz));
const lowPass = (prev: number, value: number, a: number) => a * value + (1 - a) * prev;

export type Tuning = { minCutoff: number; beta: number };

export function smooth(
  prev: Smooth | undefined,
  value: number,
  tSec: number,
  { minCutoff, beta }: Tuning = { minCutoff: MIN_CUTOFF, beta: BETA },
): Smooth {
  if (!prev) return { x: value, dx: 0, hz: HZ, t: tSec };
  const hz = tSec > prev.t ? 1 / (tSec - prev.t) : prev.hz;
  const dx = lowPass(prev.dx, (value - prev.x) * hz, alpha(hz, D_CUTOFF));
  const x = lowPass(prev.x, value, alpha(hz, minCutoff + beta * Math.abs(dx)));
  return { x, dx, hz, t: tSec };
}
