import { describe, expect, it } from 'vite-plus/test';

import {
  anonymous,
  arenaChallenge,
  arenaSummary,
  cardView,
  freeKarma,
  historyRow,
  inviteView,
  karmaStatus,
  newSeason,
  nextTier,
  pageStatus,
  people,
  potWords,
  quitWords,
  rematch,
  resultWords,
  running,
  seasonLine,
  startOpen,
} from './arena-view';
import type { Card, Detail, Invite, Overview, Person, Result } from './contract';
import { nicknameShape } from './nickname-shape';

const plan = [{ rounds: 3, steps: [{ exercise: 'pushup', goal: { type: 'reps', n: 12 } }] }];

const card = (over: Partial<Card> = {}): Card => ({
  id: 'a',
  name: 'Push-up ladder',
  plan,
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

const overview = (over: Partial<Overview> = {}): Overview => ({
  karma: 640,
  locked: 0,
  tier: 'silver',
  nickname: 'ann_lifts',
  season: { month: '2026-11', endsOn: '2026-11-30', droppedFrom: null },
  mine: [],
  finished: { count: 0, lasted: 0, karma: 0 },
  results: [],
  ...over,
});

const detail = (over: Partial<Detail> = {}): Detail => ({
  ...card(),
  code: 'k3x9',
  organizer: false,
  canCancel: false,
  people: [],
  todayDate: '2026-12-04',
  result: null,
  ...over,
});

const result = (over: Partial<Result> = {}): Result => ({
  id: 'r',
  name: 'Push-up ladder',
  plan,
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

describe('karma header', () => {
  it('counts to the next tier', () => {
    expect(nextTier(40)).toBe('260 TO SILVER');
    expect(nextTier(640)).toBe('360 TO GOLD');
    expect(nextTier(1000)).toBe('TOP TIER');
  });

  it('counts the days left in the season, today included', () => {
    const season = { month: '2026-11', endsOn: '2026-11-30', droppedFrom: null };
    expect(seasonLine(season, '2026-11-23')).toBe('NOVEMBER · 8 DAYS LEFT');
    expect(seasonLine(season, '2026-11-30')).toBe('NOVEMBER · 1 DAY LEFT');
  });

  it('says where the staked karma is', () => {
    expect(karmaStatus(overview(), false)).toBe(
      'You earn 10 karma each day you train, in an arena or not.',
    );
    expect(karmaStatus(overview({ locked: 50, mine: [card()] }), false)).toBe(
      '50 of it is staked in Push-up ladder.',
    );
    const four = [card(), card({ id: 'b' }), card({ id: 'c' }), card({ id: 'd', stake: 10 })];
    expect(karmaStatus(overview({ locked: 160, mine: four }), false)).toBe(
      '160 of it is in 4 arenas.',
    );
  });

  it('leaves out arenas you are out of and ones with nothing staked', () => {
    const mine = [card({ you: { status: 'out', today: null } }), card({ id: 'b', stake: 0 })];
    expect(karmaStatus(overview({ locked: 0, mine }), false)).toBe(
      'You earn 10 karma each day you train, in an arena or not.',
    );
  });
});

describe('new season', () => {
  const december = overview({
    karma: 300,
    season: { month: '2026-12', endsOn: '2026-12-31', droppedFrom: 'gold' },
    mine: [card({ startsOn: '2026-11-28' })],
    locked: 50,
  });

  it('shows the drop once per month', () => {
    expect(newSeason(december, null)).toEqual({
      title: 'December starts you in Silver',
      text: 'Every season everyone drops a tier and starts on its number. Gold is 700 away again.',
    });
    expect(newSeason(december, '2026-12')).toBeNull();
    expect(newSeason(overview(), null)).toBeNull();
  });

  it('names an arena whose stake crosses the reset', () => {
    expect(karmaStatus(december, true)).toBe(
      'Push-up ladder crosses the reset: its 50 stay staked and land in December.',
    );
    expect(karmaStatus(december, false)).toBe('50 of it is staked in Push-up ladder.');
  });
});

describe('your arenas', () => {
  it('draws a running card', () => {
    const view = cardView(card());
    expect(view.status).toBe('DUE TODAY');
    expect(view.of).toBe('OF 14');
    expect(view.left).toBe('6 OF 8 IN');
    expect(view.more).toBe(3);
    expect(view.faces).toEqual(['LE', 'IV', 'MA']);
    expect(view.cells.filter((cell) => cell.on)).toHaveLength(4);
    expect(view.cells.filter((cell) => cell.fill === 1)).toHaveLength(3);
  });

  it('fills today once it is done, and draws no cells for last one standing', () => {
    expect(
      cardView(card({ you: { status: 'in', today: 'done' } })).cells.filter((c) => c.fill === 1),
    ).toHaveLength(4);
    const last = cardView(card({ days: null, day: 12, joined: 9, stillIn: 4 }));
    expect(last.cells).toEqual([]);
    expect(last.of).toBe('DAYS');
    expect(last.left).toBe('4 OF 9 LEFT');
    expect(last.kind).toBe('LAST ONE STANDING');
  });

  it('waits for the result after the last day instead of showing a day due', () => {
    const judging = card({ state: 'judging', day: null, you: { status: 'in', today: null } });
    expect(cardView(judging)).toMatchObject({
      status: 'WAITING FOR THE RESULT',
      due: false,
      done: false,
      day: 14,
    });
    expect(running([judging]).map(({ id }) => id)).toEqual(['a']);
    expect(pageStatus(detail({ ...judging }))).toBe('DAY 14 OF 14 · WAITING FOR THE RESULT');
    expect(people(detail({ ...judging, people: [person('lena_v', { today: null })] }))[0].sub).toBe(
      'STILL IN',
    );
  });

  it('puts due arenas first, then done, then the ones you are out of', () => {
    const mine = [
      card({ id: 'out', you: { status: 'out', today: null } }),
      card({ id: 'done', you: { status: 'in', today: 'done' } }),
      card({ id: 'waiting', state: 'waiting', day: null }),
      card({ id: 'due' }),
    ];
    expect(running(mine).map(({ id }) => id)).toEqual(['due', 'done', 'out']);
  });
});

describe('arena page', () => {
  it('splits the pot in words', () => {
    expect(potWords(detail())).toBe(
      '8 people put in 50 each. If it ended today, the 6 still in would get 66 each: their 50 back and 16 more.',
    );
    expect(potWords(detail({ you: { status: 'out', today: null }, stillIn: 5 }))).toBe(
      '8 people put in 50 each. The 5 still in split it at the end: 80 each if nobody else drops.',
    );
    expect(potWords(detail({ state: 'waiting', joined: 3, pot: 150 }))).toBe(
      '3 people have put in 50 each so far. Everyone who joins adds 50.',
    );
    expect(potWords(detail({ stillIn: 8 }))).toBe(
      '8 people put in 50 each. If nobody drops, everyone keeps their 50.',
    );
  });

  it('lists who did today first and who is out last, latest out first', () => {
    const shown = people(
      detail({
        people: [
          person('sven_a', { status: 'out', outDay: 2, today: null }),
          person('ann_lifts', { you: true }),
          person('kai.m', { status: 'out', outDay: 3, today: null }),
          person('lena_v', { today: 'done' }),
        ],
      }),
    );
    expect(shown.map(({ name, sub }) => `${name}: ${sub}`)).toEqual([
      'lena_v: DAY 4 DONE',
      'ann_lifts (you): NOT YET TODAY',
      'kai.m: OUT ON DAY 3',
      'sven_a: OUT ON DAY 2',
    ]);
  });

  it('names deleted accounts without repeating a row key', () => {
    const shown = people(
      detail({
        people: [
          person(null, { status: 'out', outDay: 1, today: null }),
          person(null, { status: 'out', outDay: 1, today: null }),
        ],
      }),
    );
    expect(shown.map(({ name, initials }) => `${name}:${initials}`)).toEqual([
      'Deleted account:',
      'Deleted account:',
    ]);
    expect(new Set(shown.map(({ key }) => key)).size).toBe(2);
    expect(cardView(card({ faces: ['lena_v', null] })).faces).toEqual(['LE', '']);
  });

  it('lets the organizer cancel only while the server allows it, and leave otherwise', () => {
    const waiting = detail({ state: 'waiting', organizer: true });
    expect(quitWords({ ...waiting, canCancel: true })).toMatchObject({
      command: 'cancel',
      action: 'Cancel arena',
    });
    expect(quitWords(waiting)).toMatchObject({
      command: 'leave',
      text: 'You get your 50 back. You can join again until day 1 ends.',
    });
    expect(quitWords(detail({ organizer: true })).text).toBe(
      'Leaving counts as a missed day: you are out and your 50 stay in the pot.',
    );
  });
});

describe('new arena', () => {
  it('starts today at the earliest', () => {
    expect(startOpen('2026-12-04', '2026-12-03')).toBe(false);
    expect(startOpen('2026-12-04', '2026-12-04')).toBe(true);
    expect(startOpen('2026-12-04', '2026-12-05')).toBe(true);
    expect(startOpen('2026-12-04', '2027-02-02')).toBe(true);
    expect(startOpen('2026-12-04', '2027-02-03')).toBe(false);
  });

  it('starts another like a finished one with its plan, days, stake and size', () => {
    const ended = detail({ id: 'old', days: null, stake: 50, size: 12, state: 'ended' });
    expect(rematch(ended, 640)).toMatchObject({
      pick: { entry: { id: 'old', name: 'Push-up ladder' }, plan },
      days: null,
      stake: 50,
      size: 12,
    });
    expect(rematch(ended, 30).stake).toBe(30);
  });

  it('never offers negative free karma after a season reset', () => {
    expect(freeKarma({ karma: 300, locked: 400 })).toBe(0);
    expect(freeKarma({ karma: 640, locked: 100 })).toBe(540);
  });

  it('sums the arena up in a sentence', () => {
    const base = { name: 'Push-up ladder', size: 8, stake: 50, startsOn: '2026-12-01' };
    expect(arenaSummary({ ...base, days: 14 })).toBe(
      'Up to 8 people put in 50 karma each and do Push-up ladder every day from Tue 1 December to Mon 14 December. Miss a day and you are out. Everyone still in at the end splits the pot.',
    );
    expect(arenaSummary({ ...base, days: null, stake: 10 })).toBe(
      'Up to 8 people put in 10 karma each and do Push-up ladder every day from Tue 1 December. Miss a day and you are out. The last one still in takes the pot.',
    );
    expect(arenaSummary({ ...base, days: 1 })).toBe(
      'Up to 8 people put in 50 karma each and do Push-up ladder on Tue 1 December. Miss it and you are out. Everyone who does it splits the pot.',
    );
  });

  it('runs the plan for the arena’s own days, and refuses a plan this app cannot read', () => {
    expect(arenaChallenge({ name: 'x', plan, days: 21 })?.days).toBe(21);
    expect(arenaChallenge({ name: 'x', plan, days: null })?.days).toBe(365);
    expect(arenaChallenge({ name: 'x', plan: [{ rounds: 1, steps: [] }], days: 7 })).toBeNull();
  });

  it('accepts nicknames of 3 to 20 letters, digits, dots and underscores starting with a letter', () => {
    expect(nicknameShape('Ann')).toBeNull();
    expect(nicknameShape('ann_lifts.2')).toBeNull();
    expect(nicknameShape('an')).toBe('short');
    expect(nicknameShape('a'.repeat(21))).toBe('long');
    expect(nicknameShape('1ann')).toBe('start');
    expect(nicknameShape('ann lifts')).toBe('characters');
  });
});

describe('invite preview', () => {
  const invite = (over: Partial<Invite> = {}): Invite => ({
    id: 'a',
    name: 'Squat month',
    plan,
    days: 30,
    startsOn: '2026-12-01',
    stake: 50,
    size: 12,
    joined: 4,
    organizer: 'lena_v',
    tiers: ['bronze', 'gold', 'silver', 'silver'],
    member: false,
    problem: null,
    free: 640,
    ...over,
  });

  it('names people by animal, strongest tier first', () => {
    expect(anonymous(invite().tiers)).toEqual([
      { name: 'Anonymous Otter', tier: 'gold' },
      { name: 'Anonymous Heron', tier: 'silver' },
      { name: 'Anonymous Lynx', tier: 'silver' },
      { name: 'Anonymous Badger', tier: 'bronze' },
    ]);
  });

  it('says when the pot splits and why you cannot join', () => {
    expect(inviteView(invite()).rules[1].text).toBe(
      'Everyone still in on 30 December splits the pot. If nobody drops, everyone keeps their 50.',
    );
    expect(inviteView(invite()).action).toBe('Join · stake 50');
    expect(inviteView(invite({ problem: 'karma', free: 30 })).note).toBe(
      'You need 50 karma. Every day you train adds 10.',
    );
    expect(inviteView(invite({ problem: 'started' })).action).toBe('Joining closed');
  });

  it('keeps Join open after a join that lost a race, and closed after a late refusal', () => {
    expect(inviteView(invite(), 'busy')).toMatchObject({
      open: true,
      note: 'Something changed while you joined. Try again.',
    });
    expect(inviteView(invite(), 'full')).toMatchObject({
      open: false,
      note: 'This arena is full.',
    });
  });
});

describe('results', () => {
  it('splits the pot with the leftover destroyed', () => {
    expect(resultWords(result())).toMatchObject({
      title: 'You lasted all 14 days',
      text: '3 of 8 made it. The pot of 400 splits three ways; 1 is left over and goes nowhere.',
      num: '133',
      bottom: '+83 ON YOUR 50',
      when: 'ENDED MON 14 DEC',
    });
  });

  it('tells you what you lost when you were out', () => {
    expect(resultWords(result({ outDay: 3, payout: 0 }))).toMatchObject({
      title: 'It ended without you',
      text: 'You missed day 3. 3 of 8 lasted to the end and split the pot, your 50 with it.',
      num: '−50',
      bottom: 'LOST ON DAY 3',
    });
  });

  it('tells a shared last-one-standing win from a lone one', () => {
    const shared = result({ days: null, place: 1, size: 6, lasted: 0, outDay: 9 });
    expect(resultWords({ ...shared, payout: 150, pot: 300, winners: 2 })).toMatchObject({
      title: 'You went out last, together',
      text: 'The last 2 of you all missed day 9, so you split the pot of 300.',
      num: '150',
    });
    expect(
      resultWords({ ...shared, place: 3, outDay: 4, payout: 0, pot: 300, winners: 2 }).text,
    ).toBe(
      'You missed day 4. The last 2 went out on the same day and split the pot, your 50 with it.',
    );
  });

  it('counts a zero-stake win as a win', () => {
    const free = { stake: 0, payout: 0, pot: 0 };
    expect(
      resultWords(
        result({ ...free, days: null, place: 1, size: 6, lasted: 0, outDay: 9, winners: 2 }),
      ),
    ).toMatchObject({
      title: 'You went out last, together',
      text: 'The last 2 of you all missed day 9, so you share the win.',
      num: '0',
      bottom: 'NOTHING WAS STAKED',
    });
    expect(resultWords(result({ ...free, winners: 3 }))).toMatchObject({
      title: 'You lasted all 14 days',
      text: '3 of 8 made it. Nobody put in karma: this one was only about lasting.',
    });
  });

  it('says nobody lasted when everyone went out', () => {
    expect(resultWords(result({ lasted: 0, outDay: 12, payout: 0, winners: 0 }))).toMatchObject({
      title: 'Nobody lasted',
      text: 'You missed day 12, and by the end so had everyone else. The pot of 400 goes nowhere.',
      num: '−50',
    });
  });

  it('gives stakes back when everyone made it or nobody came', () => {
    expect(resultWords(result({ lasted: 8, payout: 50, winners: 8 }))).toMatchObject({
      title: 'Everyone made it',
      num: '50',
    });
    expect(
      resultWords(result({ state: 'cancelled', size: 1, payout: 50, endedOn: '2026-12-01' })),
    ).toMatchObject({ title: 'Nobody else came', when: 'CANCELLED TUE 1 DEC', num: '50' });
  });

  it('shows the recorded payout after a merge made the roster look like everyone lasted', () => {
    const merged = result({ size: 2, lasted: 2, winners: 2, payout: 75, pot: 150 });
    expect(resultWords(merged)).toMatchObject({
      text: '2 of 2 made it. The pot of 150 splits two ways.',
      num: '75',
      bottom: '+25 ON YOUR 50',
    });
    expect(historyRow(merged, 'Plank')).toMatchObject({
      how: 'LASTED · 2 OF 2 MADE IT',
      num: '+25',
    });
  });

  it('rows history by how you came out', () => {
    expect(
      historyRow(
        result({ days: null, place: 1, size: 6, lasted: 1, payout: 300, winners: 1 }),
        'Plank',
      ),
    ).toMatchObject({
      what: 'PLANK · 6 PEOPLE',
      how: 'LAST ONE STANDING · YOU WON',
      num: '+250',
    });
    expect(
      historyRow(
        result({ days: null, place: 2, size: 9, lasted: 1, outDay: 7, payout: 0, winners: 1 }),
        'Plank',
      ),
    ).toMatchObject({ how: 'LAST ONE STANDING · 2ND OF 9', won: false, num: '−50' });
    expect(
      historyRow(
        result({ days: null, place: 1, size: 9, lasted: 0, outDay: 7, payout: 225, winners: 2 }),
        'Plank',
      ),
    ).toMatchObject({ how: 'LAST ONE STANDING · SHARED THE WIN', won: true, num: '+175' });
    expect(historyRow(result({ outDay: 3, payout: 0 }), 'Dips')).toMatchObject({
      how: 'OUT ON DAY 3',
      num: '−50',
    });
    expect(historyRow(result({ lasted: 15, size: 15, payout: 50, winners: 15 }), 'Plank').how).toBe(
      'LASTED · ALL 15 MADE IT',
    );
  });
});
