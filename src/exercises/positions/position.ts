import type { BodyPart, Pose } from '@/exercises/body/geometry';

export type Position<P> = {
  ready: string;
  lost: string;
  parts: readonly BodyPart[];
  read: (pose: Pose) => P | null;
  setup: (p: P) => string | null;
  form: (p: P) => string | null;
};
