import { exercise, SETUP } from './exercise';
import { cycle } from './kinds/cycle';
import { elevation } from './measures/elevation';
import { jointAngle } from './measures/joint-angle';
import { bothSides } from './measures/measure';
import { standingPosition } from './positions/standing';

const down = 100;

const squatCycle = cycle(standingPosition, bothSides(jointAngle('knee'), 35), {
  // shortcut: one top for everyone, so people who stand straight lose ~10° of lockout strictness.
  // Try an adaptive top: measure the stance while waiting, use min(160, stance − a few °) with a
  // floor (~145°); test it once we have squat sets from more people.
  up: 150,
  down,
  shallow: 140,
  fastMs: 800,
  short: 'Go deeper',
  also: { measure: elevation('thigh'), down: 44, shallow: 72 },
});

const hint = 'Counting starts once you stand tall.';
const how = [`Sit back until your knees reach ${down}°`, 'Stand all the way up'];

export const squat = exercise(squatCycle, {
  name: 'squats',
  placement: 'front-upright',
  ...SETUP['front-upright'],
  hint,
  how,
});

// shortcut: squat's thresholds, tuned front-on; side-on lunges counted as squats on clips without
// gravity (the far leg is too rough to tell them apart). Record side-on squat and lunge clips, retune.
export const sideSquat = exercise(squatCycle, {
  name: 'squats',
  placement: 'side-upright',
  ...SETUP['side-upright'],
  hint,
  how,
});
