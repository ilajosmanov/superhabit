export type Clock = { take: string; time: number; playing: boolean; glide: boolean };
export type Report = Clock & { n: number };
export type Shown = { take: string; time: number; n: number };

const SNAP_S = 0.25;
const LEAD_S = 0.3;

export function tick(shown: Shown | null, report: Report | null, dt: number): Shown | null {
  'worklet';
  if (!report) return null;
  const snap = { take: report.take, time: report.time, n: report.n };
  if (!shown || shown.take !== report.take) return snap;
  if (!report.playing && shown.time === report.time) return shown;
  if (shown.n === report.n)
    return report.playing
      ? { ...shown, time: Math.min(shown.time + dt, report.time + LEAD_S) }
      : shown;
  const ahead = shown.time + (report.playing ? dt : 0);
  if (!report.glide || !report.playing || Math.abs(report.time - ahead) > SNAP_S) return snap;
  return { ...snap, time: (ahead + report.time) / 2 };
}
