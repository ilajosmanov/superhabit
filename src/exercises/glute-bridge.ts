import { exercise, SETUP } from './exercise';
import { cycle } from './kinds/cycle';
import { elevation } from './measures/elevation';
import { jointAngle } from './measures/joint-angle';
import { kneesBentPosition } from './positions/back';

export const gluteBridge = exercise(
  // shortcut: a bridge twisted at the hips reads straight side-on and counts; judge it front-on if
  // twisted bridges ever matter.
  cycle(kneesBentPosition, jointAngle('hip', 'picture'), {
    up: 155,
    down: 170,
    shallow: 160,
    fastMs: 1000,
    short: 'Lift your hips higher',
    also: { measure: elevation('hips'), down: 8, shallow: 5 },
  }),
  {
    name: 'glute bridges',
    placement: 'side-floor',
    ...SETUP['side-floor'],
    hint: 'Lie back, knees bent, feet planted. Lift your hips, then lower to count.',
    how: ['Lift your hips into a straight line', 'Lower them to count'],
  },
);
