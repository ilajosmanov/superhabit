import type { Card, Detail, Invite, Listing, Overview, Person } from '@/arenas/contract';

const ladder = [
  {
    rounds: 3,
    steps: [{ exercise: 'pushup', goal: { type: 'reps', n: 12, last: 25 } }],
  },
];
const squats = [
  {
    rounds: 3,
    steps: [
      { exercise: 'squat', goal: { type: 'reps', n: 20 } },
      { exercise: 'wall-sit', goal: { type: 'seconds', n: 45 } },
      { exercise: 'rest', goal: { type: 'seconds', n: 60 } },
    ],
  },
];
const plank = [{ rounds: 1, steps: [{ exercise: 'plank', goal: { type: 'seconds', n: 120 } }] }];

export const card = (over: Partial<Card> = {}): Card => ({
  id: 'ladder',
  name: 'Push-up ladder',
  plan: ladder,
  days: 14,
  dailyTotal: false,
  endless: false,
  public: true,
  startsOn: '2026-12-01',
  stake: 50,
  size: 8,
  joined: 8,
  stillIn: 6,
  pot: 400,
  state: 'running',
  day: 4,
  you: { status: 'in', today: 'pending' },
  faces: ['lena_v', 'ivo.p', 'marek'],
  ...over,
});

const LADDER = card();

export const overview = (over: Partial<Overview> = {}): Overview => ({
  free: 480,
  reserved: 160,
  tier: 'silver',
  nickname: 'ann_lifts',
  season: { month: '2026-12', droppedFrom: null },
  organizing: true,
  mine: [
    LADDER,
    card({
      id: 'squats',
      name: 'Morning squats',
      plan: squats,
      days: 7,
      startsOn: '2026-12-02',
      stillIn: 3,
      day: 3,
    }),
    card({
      id: 'plank',
      name: 'Plank-off',
      plan: plank,
      days: 7,
      endless: true,
      startsOn: '2026-12-01',
      stake: 10,
      day: 4,
      you: { status: 'in', today: 'done' },
    }),
    card({
      id: 'dips',
      name: 'Dip week',
      days: 7,
      startsOn: '2026-12-08',
      state: 'waiting',
      day: null,
      you: { status: 'in', today: null },
    }),
  ],
  listed: [],
  finished: { count: 7, lasted: 4, karma: 323 },
  results: [],
  ...over,
});

export const person = (name: string, over: Partial<Person> = {}): Person => ({
  name,
  alias: false,
  tier: 'silver',
  you: false,
  organizer: false,
  status: 'in',
  outDay: null,
  left: false,
  today: 'pending',
  ...over,
});

export const detail = (over: Partial<Detail> = {}): Detail => ({
  ...LADDER,
  code: 'k3x9q',
  canCancel: false,
  people: [person('lena_v', { organizer: true }), person('ann_lifts', { you: true })],
  result: null,
  ...over,
});

export const invite = (over: Partial<Invite> = {}): Invite => ({
  id: 'squats',
  name: 'Squat month',
  plan: squats,
  days: 21,
  dailyTotal: false,
  endless: false,
  public: true,
  startsOn: '2026-12-08',
  stake: 50,
  size: 12,
  joined: 4,
  stillIn: 4,
  pot: 200,
  state: 'waiting',
  day: null,
  people: [
    person('Dinosaur', { alias: true, organizer: true, tier: 'gold', today: null }),
    person('Chicken', { alias: true, today: null }),
  ],
  member: false,
  problem: null,
  free: 640,
  ...over,
});

export const listing = (over: Partial<Listing> = {}): Listing => ({
  code: 'p7m2a',
  name: 'Squat month',
  days: 21,
  dailyTotal: false,
  endless: false,
  public: true,
  startsOn: '2026-12-08',
  stake: 20,
  size: 12,
  joined: 3,
  ...over,
});
