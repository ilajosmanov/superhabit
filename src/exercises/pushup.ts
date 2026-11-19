import { exercise, SETUP } from './exercise';
import { cycle } from './kinds/cycle';
import { jointAngle } from './measures/joint-angle';
import { plankPosition } from './positions/plank';

// shortcut: all on one phone leaning on the floor, the body near side-on; elbows flared at a body
// turned to the lens read shallower, so re-tune on clips from other setups.
const down = 90;

export const pushup = exercise(
  cycle(plankPosition, jointAngle('elbow', 'picture'), {
    up: 140,
    down,
    shallow: 120,
    fastMs: 600,
    short: 'Go lower',
  }),
  {
    name: 'push-ups',
    placement: 'side-floor',
    ...SETUP['side-floor'],
    hint: 'Counting starts once you hold a plank.',
    how: [`Lower until your elbows reach ${down}°`, 'Press back up to straight arms'],
  },
);
