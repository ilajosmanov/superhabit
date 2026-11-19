import type { Joints } from '@/exercises/body/geometry';
import type { Detector, Progress } from '@/exercises/kinds/progress';

export type Placement = 'front-upright' | 'side-floor' | 'side-upright';
export type Orientation = 'portrait' | 'landscape';
export const orientation = (p: Placement): Orientation =>
  p === 'side-floor' ? 'landscape' : 'portrait';

export const SETUP: Record<Placement, { place: string; steps: readonly string[] }> = {
  'front-upright': {
    place: 'Stand the phone upright',
    steps: ['Prop it up on its short edge', '2 to 3 m away, facing you', 'Head to feet in frame'],
  },
  'side-upright': {
    place: 'Stand the phone upright',
    steps: [
      'Prop it up on its short edge',
      '2 to 3 m away, side-on to you',
      'Head to feet in frame',
    ],
  },
  'side-floor': {
    place: 'Turn the phone sideways',
    steps: [
      'Lay it on the floor on its long edge',
      'About 2 m away, side-on to you',
      'Head to feet in frame',
    ],
  },
};

export type Measured = { joints: Joints };

export type Labels = {
  name: string;
  placement: Placement;
  place: string;
  steps: readonly string[];
  hint: string;
  how: readonly string[];
};

export type Exercise<S extends Progress, M extends Measured> = Detector<S, M> & Labels;

export const exercise = <S extends Progress, M extends Measured>(
  detector: Detector<S, M>,
  labels: Labels,
): Exercise<S, M> => ({ ...detector, ...labels });
