import { exercise, SETUP } from './exercise';
import { cycle } from './kinds/cycle';
import { jointAngle } from './measures/joint-angle';
import { bothSides } from './measures/measure';
import { spread } from './measures/spread';
import { uprightPosition } from './positions/standing';

const down = 115;

const lungeCycle = cycle(uprightPosition, bothSides(jointAngle('knee'), 50, 'lower'), {
  up: 140,
  down,
  shallow: 130,
  fastMs: 800,
  short: 'Go lower',
  also: { measure: spread('forward'), down: 0.5, shallow: 0.3 },
});

export const lunge = exercise(lungeCycle, {
  name: 'lunges',
  placement: 'side-upright',
  place: SETUP['side-upright'].place,
  steps: [
    'Prop it up on its short edge',
    '2 to 3 m away, side-on or facing you',
    'Facing it, step back',
  ],
  hint: 'Counting starts once you stand tall. Either leg forward counts.',
  how: [`Step back or forward until your front knee reaches ${down}°`, 'Push back up to standing'],
});
