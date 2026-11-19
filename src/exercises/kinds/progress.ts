import type { BodyPart, Pose } from '@/exercises/body/geometry';
import type { Gauge } from '@/lib/depth';

export type Kind = 'cycle' | 'hold' | 'sequence';
export type Phase = 'waiting' | 'up' | 'down' | 'active';

export type Rep = {
  startMs: number | null;
  bottomMs: number | null;
  endMs: number | null;
  counted: boolean;
  cues: string[];
  depth: number | null;
  upMs: number | null;
};

export type Progress = {
  reps: number;
  noReps: number;
  heldMs: number;
  phase: Phase;
  broken: boolean;
  lastRep: Rep | null;
  told?: string | null;
};

export type Counter<S extends Progress, M> = {
  kind: Kind;
  initial: S;
  step(s: S, sample: M | null, nowMs: number): S;
  reset(s: S): S;
  live(s: S): { signal: number | null; lowest: number | null };
};

export type Detector<S extends Progress, M> = Counter<S, M> & {
  ready: string;
  parts: readonly BodyPart[];
  gauge: Gauge | null;
  measure(pose: Pose): M | null;
  stats(s: S): string | null;
};

export const fmtMs = (ms: number | null) => (ms === null ? '—' : `${(ms / 1000).toFixed(1)}s`);
