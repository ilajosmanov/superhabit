import type { BodyPart, Joints, Pose, Side } from '@/exercises/body/geometry';

export type Reading = { value: number; joints: Joints };

export type Measure = {
  parts: readonly BodyPart[];
  range: readonly [number, number];
  read: (pose: Pose, side: Side) => Reading | null;
};

export const bothSides = (
  m: Measure,
  gap: number,
  read: 'higher' | 'lower' = 'higher',
): Measure => ({
  ...m,
  read: (pose, side) => {
    const own = m.read(pose, side);
    const other = m.read(pose, side === 'left' ? 'right' : 'left');
    if (!own || !other) return own;
    if (Math.abs(own.value - other.value) > gap) return null;
    return { ...own, value: (read === 'lower' ? Math.min : Math.max)(own.value, other.value) };
  },
});
