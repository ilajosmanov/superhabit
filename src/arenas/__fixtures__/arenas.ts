import type { Card, Detail, Invite, Overview, Person, Result } from '@/arenas/contract';

const TODAY = '2026-12-04';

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

const card = (over: Partial<Card>): Card => ({
  id: 'ladder',
  name: 'Push-up ladder',
  plan: ladder,
  days: 14,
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

const LADDER = card({});
const SQUATS = card({
  id: 'squats',
  name: 'Morning squats',
  plan: squats,
  days: 30,
  startsOn: '2026-11-26',
  size: 5,
  joined: 5,
  stillIn: 3,
  pot: 250,
  day: 9,
  faces: ['sana', 'jo_k', 'tim'],
});
const PLANK = card({
  id: 'plank',
  name: 'Plank-off',
  plan: plank,
  days: null,
  startsOn: '2026-11-23',
  stake: 10,
  size: 9,
  joined: 9,
  stillIn: 4,
  pot: 90,
  day: 12,
  you: { status: 'in', today: 'done' },
  faces: ['rune', 'emma', 'bo'],
});
const DIPS = card({
  id: 'dips',
  name: 'Dip week',
  plan: ladder,
  days: 7,
  startsOn: '2026-12-08',
  size: 6,
  joined: 3,
  stillIn: 3,
  pot: 150,
  state: 'waiting',
  day: null,
  you: { status: 'in', today: null },
});

const overview = (over: Partial<Overview>): Overview => ({
  karma: 640,
  locked: 160,
  tier: 'silver',
  nickname: 'ann_lifts',
  season: { month: '2026-12', endsOn: '2026-12-31', droppedFrom: null },
  mine: [LADDER, SQUATS, PLANK, DIPS],
  finished: { count: 7, lasted: 4, karma: 323 },
  results: [],
  ...over,
});

const result = (over: Partial<Result>): Result => ({
  id: 'r-ladder',
  name: 'Push-up ladder',
  plan: ladder,
  days: 14,
  endedOn: '2026-12-14',
  state: 'ended',
  size: 8,
  lasted: 3,
  place: null,
  outDay: null,
  stake: 50,
  payout: 133,
  pot: 400,
  winners: 3,
  ...over,
});

const RESULTS = {
  split: result({}),
  everyone: result({ lasted: 8, payout: 50, winners: 8 }),
  out: result({ outDay: 3, payout: 0 }),
  cancelled: result({
    state: 'cancelled',
    size: 1,
    lasted: 1,
    payout: 50,
    endedOn: '2026-12-01',
    winners: 0,
  }),
  won: result({
    days: null,
    place: 1,
    size: 6,
    lasted: 1,
    payout: 300,
    pot: 300,
    winners: 1,
    plan: plank,
    name: 'Plank-off',
  }),
  shared: result({
    days: null,
    place: 1,
    size: 6,
    lasted: 0,
    outDay: 19,
    payout: 150,
    pot: 300,
    winners: 2,
    plan: plank,
    name: 'Plank-off',
  }),
  free: result({
    days: null,
    place: 1,
    size: 6,
    lasted: 1,
    stake: 0,
    payout: 0,
    pot: 0,
    winners: 1,
  }),
  nobody: result({ lasted: 0, outDay: 12, payout: 0, winners: 0 }),
};

export const OVERVIEWS = {
  'first-time': overview({
    karma: 40,
    locked: 0,
    tier: 'bronze',
    mine: [],
    finished: { count: 0, lasted: 0, karma: 0 },
  }),
  'one-due': overview({ locked: 50, mine: [LADDER] }),
  judging: overview({
    locked: 50,
    mine: [
      card({
        state: 'judging',
        day: null,
        startsOn: '2026-11-20',
        you: { status: 'in', today: null },
      }),
    ],
  }),
  several: overview({}),
  'new-season': overview({
    karma: 300,
    locked: 50,
    mine: [card({ startsOn: '2026-11-24', day: 11 })],
    season: { month: '2026-12', endsOn: '2026-12-31', droppedFrom: 'gold' },
  }),
  result: overview({ results: [RESULTS.split] }),
};

const person = (nickname: string | null, over: Partial<Person> = {}): Person => ({
  nickname,
  tier: 'silver',
  you: false,
  organizer: false,
  status: 'in',
  outDay: null,
  today: 'pending',
  ...over,
});

const ROSTER = (today: 'done' | 'pending', out: boolean) => [
  person('lena_v', { tier: 'gold', today: 'done', organizer: true }),
  person('ann_lifts', {
    you: true,
    ...(out ? { status: 'out', outDay: 3, today: null } : { today }),
  }),
  person('ivo.p', { today: 'done' }),
  person('marek', { tier: 'bronze', today: 'done' }),
  person('noor_h'),
  person('theo99', { tier: 'bronze' }),
  person('sven_a', { tier: 'gold', status: 'out', outDay: 2, today: null }),
  person('kai.m', { tier: 'bronze', status: 'out', outDay: 3, today: null }),
  person(null, { tier: 'bronze', status: 'out', outDay: 1, today: null }),
  person(null, { status: 'out', outDay: 1, today: null }),
];

const detail = (over: Partial<Detail>): Detail => ({
  ...LADDER,
  code: 'k3x9q',
  organizer: false,
  canCancel: false,
  people: ROSTER('pending', false),
  todayDate: TODAY,
  result: null,
  ...over,
});

const WAITING = detail({
  canCancel: true,
  state: 'waiting',
  day: null,
  joined: 3,
  stillIn: 3,
  pot: 150,
  you: { status: 'in', today: null },
  organizer: true,
  people: [
    person('lena_v', { tier: 'gold', today: null }),
    person('ann_lifts', { you: true, organizer: true, today: null }),
    person('ivo.p', { today: null }),
  ],
});

export const DETAILS = {
  due: detail({}),
  done: detail({ you: { status: 'in', today: 'done' }, people: ROSTER('done', false) }),
  out: detail({ you: { status: 'out', today: null }, stillIn: 5, people: ROSTER('pending', true) }),
  waiting: WAITING,
  'too-late-to-cancel': { ...WAITING, canCancel: false },
  last: detail({
    ...PLANK,
    code: 'p1nk',
    organizer: false,
    people: ROSTER('done', false).slice(0, 5),
    todayDate: TODAY,
    result: null,
  }),
  judging: detail({
    state: 'judging',
    day: null,
    startsOn: '2026-11-20',
    you: { status: 'in', today: null },
    people: ROSTER('pending', false).map((one) =>
      one.status === 'in' ? { ...one, today: null } : one,
    ),
  }),
  ended: detail({ state: 'ended', result: RESULTS.split }),
};

const invite = (over: Partial<Invite>): Invite => ({
  id: 'squats',
  name: 'Squat month',
  plan: squats,
  days: 30,
  startsOn: '2026-12-08',
  stake: 50,
  size: 12,
  joined: 4,
  organizer: 'lena_v',
  tiers: ['silver', 'gold', 'bronze', 'silver'],
  member: false,
  problem: null,
  free: 640,
  ...over,
});

export const INVITES = {
  invite: invite({}),
  karma: invite({ problem: 'karma', free: 30 }),
  closed: invite({ problem: 'started', startsOn: '2026-12-01', joined: 12 }),
  last: invite({ days: null, name: 'Plank-off', plan: plank, stake: 10 }),
};
