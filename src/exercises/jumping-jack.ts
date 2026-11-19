import { exercise } from './exercise';
import { cycle } from './kinds/cycle';
import { jointAngle } from './measures/joint-angle';
import { bothSides } from './measures/measure';
import { spread } from './measures/spread';
import { standingPosition } from './positions/standing';

const overhead = 130;

// shortcut: one person's sets; recheck `down: 0.5` against the 0.57 low peak with more people.
const jackCycle = cycle(standingPosition, bothSides(jointAngle('shoulder'), 45, 'lower'), {
  up: 45,
  down: overhead,
  shallow: 90,
  fastMs: 0,
  short: 'Arms overhead, feet wide',
  also: { measure: spread('sideways'), down: 0.5, shallow: 0.35, up: 0.35 },
});

export const jumpingJack = exercise(jackCycle, {
  name: 'jumping jacks',
  placement: 'front-upright',
  place: 'Prop the phone upright',
  steps: [
    'Face the camera, about 2 m away',
    'Keep your feet and raised hands in frame',
    'Leave room to jump your feet apart',
  ],
  hint: 'Counting starts once you stand tall with your arms down.',
  how: ['Jump wide with arms overhead', 'Jump back to count'],
});
