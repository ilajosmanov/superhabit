export type Gauge = { down: number; up: number };

const OVER = 1.25;

export function past(value: number, gauge: Gauge) {
  'worklet';
  return (value - gauge.up) / (gauge.down - gauge.up);
}

export function depthAt(value: number, gauge: Gauge) {
  'worklet';
  return Math.min(OVER, Math.max(0, past(value, gauge))) / OVER;
}

export const countsAt = (gauge: Gauge) =>
  `${gauge.down < gauge.up ? '≤' : '≥'} ${depthText(gauge.down)}`;

export function depthText(value: number) {
  'worklet';
  return `${Math.round(value)}°`;
}
