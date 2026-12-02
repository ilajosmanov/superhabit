import { describe, expect, it } from 'vite-plus/test';

import { card, detail, listing, overview, person } from './__fixtures__/arenas';
import {
  arenaChallenge,
  cardView,
  cycleStart,
  karmaStatus,
  listedRow,
  newSeason,
  nextTier,
  outWords,
  pageRefused,
  pageStatus,
  people,
  potWords,
  quitWords,
  seasonLine,
  takeoverLine,
  trainsOn,
  yours,
} from './arena-view';

const TODAY = '2026-11-26';

const plan = [{ rounds: 3, steps: [{ exercise: 'pushup', goal: { type: 'reps', n: 12 } }] }];

describe('karma header', () => {
  it('counts to the next tier', () => {
    expect(nextTier(40)).toBe('260 TO SILVER');
    expect(nextTier(640)).toBe('360 TO GOLD');
    expect(nextTier(1000)).toBe('TOP TIER');
  });

  it('counts the days left in the phone’s month, today included, and never 0', () => {
    expect(seasonLine('2026-11-23')).toBe('NOVEMBER · 8 DAYS LEFT');
    expect(seasonLine('2026-11-30')).toBe('NOVEMBER · 1 DAY LEFT');
    expect(seasonLine('2026-12-01')).toBe('DECEMBER · 31 DAYS LEFT');
  });

  it('says where the staked karma is', () => {
    expect(karmaStatus(overview({ reserved: 0, mine: [] }), false)).toBe(
      'You earn 10 karma each day you train, in an arena or not.',
    );
    expect(karmaStatus(overview({ reserved: 50, mine: [card()] }), false)).toBeNull();
    const four = [card(), card({ id: 'b' }), card({ id: 'c' }), card({ id: 'd', stake: 10 })];
    expect(karmaStatus(overview({ reserved: 160, mine: four }), false)).toBeNull();
    expect(
      karmaStatus(
        overview({ reserved: 0, mine: [card({ you: { status: 'out', today: null } })] }),
        false,
      ),
    ).toBe('You earn 10 karma each day you train, in an arena or not.');
    const outOfOne = [
      card({ id: 'lost', stake: 5, you: { status: 'out', today: null } }),
      card({ stake: 5 }),
    ];
    expect(karmaStatus(overview({ reserved: 10, mine: outOfOne }), false)).toBeNull();
  });
});

describe('new season', () => {
  const december = overview({
    free: 250,
    season: { month: '2026-12', droppedFrom: 'gold' },
    mine: [card({ startsOn: '2026-11-28', state: 'judging', day: null })],
    reserved: 50,
  });

  it('shows the drop once per month', () => {
    expect(newSeason(december, null)).toEqual({
      title: 'December starts you in Silver',
      text: 'Every season everyone drops a tier and starts on its number. Gold is 700 away again.',
    });
    expect(newSeason(december, '2026-12')).toBeNull();
    expect(newSeason(overview(), null)).toBeNull();
  });

  it('names a November arena whose result lands in December', () => {
    expect(karmaStatus(december, true)).toBe(
      'Push-up ladder crosses the reset: its 50 stay staked and land in December.',
    );
    expect(karmaStatus(december, false)).toBeNull();
  });
});

describe('your arenas', () => {
  it('draws a running card, counting only the other people still in beyond the faces', () => {
    const view = cardView(card(), TODAY);
    expect(view).toMatchObject({ status: 'DUE TODAY', of: 'OF 14', left: '6 OF 8 IN', more: 2 });
    expect(view.faces).toEqual(['LE', 'IV', 'MA']);
    expect(view.cells.filter((cell) => cell.on)).toHaveLength(4);
    expect(view.cells.filter((cell) => cell.fill === 1)).toHaveLength(3);
    expect(cardView(card({ size: 2, joined: 2, stillIn: 2, faces: ['bob'] }), TODAY).more).toBe(0);
    expect(
      cardView(
        card({ stillIn: 5, faces: ['bob', 'cy', 'di'], you: { status: 'out', today: null } }),
        TODAY,
      ).more,
    ).toBe(2);
  });

  it('fills today once it is done, and draws no cells for last one standing', () => {
    expect(
      cardView(card({ you: { status: 'in', today: 'done' } }), TODAY).cells.filter(
        (c) => c.fill === 1,
      ),
    ).toHaveLength(4);
    const last = cardView(card({ days: 7, endless: true, day: 12, joined: 9, stillIn: 4 }), TODAY);
    expect(last).toMatchObject({ cells: [], of: 'DAYS', left: '4 OF 9 LEFT' });
    expect(last.kind).toBe('LAST ONE STANDING');
    expect(cardView(card({ days: 60, day: 12 }), TODAY).cells).toEqual([]);
  });

  it('waits for the result after the last day instead of showing a day due', () => {
    const judging = card({ state: 'judging', day: null, you: { status: 'in', today: null } });
    expect(cardView(judging, TODAY)).toMatchObject({
      status: 'WAITING FOR THE RESULT',
      due: false,
      done: false,
      day: 14,
    });
    expect(yours([judging]).map(({ id }) => id)).toEqual(['ladder']);
    expect(pageStatus(detail({ ...judging }))).toBe('DAY 14 OF 14 · WAITING FOR THE RESULT');
    expect(people(detail({ ...judging, people: [person('lena_v', { today: null })] }))[0].sub).toBe(
      'STILL IN',
    );
  });

  it('puts due arenas first, then done, then the ones not started by start date, then the ones you are out of', () => {
    const waiting = {
      state: 'waiting' as const,
      day: null,
      you: { status: 'in' as const, today: null },
    };
    const mine = [
      card({ id: 'out', you: { status: 'out', today: null } }),
      card({ id: 'later', ...waiting, startsOn: '2026-12-10' }),
      card({ id: 'done', you: { status: 'in', today: 'done' } }),
      card({ id: 'soon', ...waiting, startsOn: '2026-11-27' }),
      card({ id: 'due' }),
    ];
    expect(yours(mine).map(({ id }) => id)).toEqual(['due', 'done', 'soon', 'later', 'out']);
  });

  it('counts down to the start on a card that has not started', () => {
    const view = cardView(
      card({
        state: 'waiting',
        day: null,
        startsOn: '2026-11-28',
        joined: 2,
        size: 5,
        you: { status: 'in', today: null },
      }),
      '2026-11-26',
    );
    expect(view).toMatchObject({
      status: 'STARTS SAT 28 NOV',
      day: 2,
      of: 'DAYS TO GO',
      left: '2 OF 5 IN',
      due: false,
      done: false,
    });
    expect(view.cells.filter((cell) => cell.on)).toHaveLength(0);
  });

  it('runs the copied challenge on the phone, one cycle at a time when it repeats', () => {
    const copy = { name: 'x', plan, days: 7, dailyTotal: false };
    expect(arenaChallenge(copy)).toMatchObject({ days: 7, dailyTotal: false });
    expect(arenaChallenge({ ...copy, plan: [{ rounds: 1, steps: [] }] })).toBeNull();
    const endless = { startsOn: '2026-12-01', days: 7 };
    expect(cycleStart({ ...endless, day: null })).toBe('2026-12-01');
    expect(cycleStart({ ...endless, day: 7 })).toBe('2026-12-01');
    expect(cycleStart({ ...endless, day: 9 })).toBe('2026-12-08');
  });

  it('lists a public arena with its start, length and seats', () => {
    expect(listedRow(listing()).sub).toBe('8 DEC · 21 DAYS · 3 OF 12 IN');
    expect(listedRow(listing({ endless: true })).sub).toBe('8 DEC · ∞ · 3 OF 12 IN');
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
    expect(potWords(detail({ stillIn: 1, pot: 400 }))).toBe(
      '8 people put in 50 each. Everyone else is out, so the last one in takes all 400.',
    );
    expect(potWords(detail({ state: 'waiting', joined: 3, pot: 150 }))).toBe(
      '3 people have put in 50 each so far. Everyone who joins adds 50.',
    );
    expect(potWords(detail({ days: 7, endless: true, startsOn: '2026-12-01', pot: 90 }))).toBe(
      '8 people put in 50 each. The last one still in takes all 90. If more are still in after Sunday 28 February, they split it.',
    );
  });

  it('lists who did today first and who is out last, latest out first, aliases without initials', () => {
    const shown = people(
      detail({
        people: [
          person('sven_a', { status: 'out', outDay: 2, today: null }),
          person('ann_lifts', { you: true }),
          person('kai.m', { status: 'out', outDay: 3, left: true, today: null }),
          person('lena_v', { today: 'done' }),
          person('Chicken', { alias: true, status: 'out', outDay: 1, today: null }),
          person('Chicken', { alias: true, status: 'out', outDay: 1, today: null }),
        ],
      }),
    );
    expect(shown.map(({ name, sub }) => `${name}: ${sub}`)).toEqual([
      'lena_v: DAY 4 DONE',
      'ann_lifts (you): NOT YET TODAY',
      'kai.m: LEFT ON DAY 3',
      'sven_a: OUT ON DAY 2',
      'Chicken: OUT ON DAY 1',
      'Chicken: OUT ON DAY 1',
    ]);
    expect(new Set(shown.map(({ key }) => key)).size).toBe(6);
    expect(shown.map(({ initials }) => initials).slice(3)).toEqual(['SV', null, null]);
  });

  it('tells you that you left rather than missed a day', () => {
    const out = { status: 'out', outDay: 2, today: null } as const;
    expect(outWords(detail({ people: [person('ann_lifts', { you: true, ...out })] }))).toBe(
      'You missed day 2',
    );
    expect(
      outWords(detail({ people: [person('ann_lifts', { you: true, ...out, left: true })] })),
    ).toBe('You left on day 2');
  });

  it('lets the organizer cancel only while the server allows it, and says what leaving does', () => {
    const organizer = [person('ann_lifts', { you: true, organizer: true })];
    const waiting = detail({ state: 'waiting', people: organizer });
    expect(quitWords({ ...waiting, canCancel: true })).toMatchObject({
      command: 'cancel',
      action: 'Cancel arena',
    });
    expect(quitWords(waiting)).toMatchObject({
      command: 'leave',
      text: 'You get your 50 back. It has started in some time zones, so it goes on without you.',
    });
    expect(quitWords(detail({ state: 'waiting' })).text).toBe('You get your 50 back.');
    expect(quitWords(detail({ people: organizer })).text).toBe(
      'Once it has started, leaving puts you out and your 50 stay in the pot.',
    );
  });

  it('tells a refused leave from a refused cancel', () => {
    const started = { problem: 'started' } as const;
    expect(pageRefused('leave', started)).toBe(
      'It started before you left, so leaving now puts you out and your stake stays in the pot. Leave again if you still want to.',
    );
    expect(pageRefused('cancel', started)).toBe(
      'Too late to cancel: it has already started in some time zones.',
    );
    expect(pageRefused('leave', { problem: 'over' })).toBe('This arena is already over.');
  });
});

describe('trainsOn', () => {
  it('offers no arena workout past the last day, even from a saved page that still says running', () => {
    const endless = detail({ days: 7, endless: true, startsOn: '2026-12-01', day: 90 });
    expect(trainsOn(endless, '2027-02-28')).toBe(true);
    expect(trainsOn(endless, '2027-03-01')).toBe(false);
    const fixed = detail({ days: 7, endless: false, startsOn: '2026-12-01', day: 7 });
    expect(trainsOn(fixed, '2026-12-07')).toBe(true);
    expect(trainsOn(fixed, '2026-12-08')).toBe(false);
    expect(trainsOn(detail({ you: { status: 'out', today: null } }), '2026-12-03')).toBe(false);
  });
});

describe('takeover line', () => {
  const run = { id: 'r', day: 4, days: 14, from: '2026-11-23', progress: [1, 1, 1, 0] };

  it('says a run you trained on stops on the arena start and you start day 1 with everyone', () => {
    expect(takeoverLine(run, true, '2026-12-01', TODAY)).toBe(
      "You're on day 4. Your run stops on Tue 1 Dec and you start day 1 with everyone.",
    );
    expect(takeoverLine(run, true, TODAY, TODAY)).toBe(
      "You're on day 4. Your run stops today and you start day 1 with everyone.",
    );
  });

  it('says a run you have not trained on, planned or going, is replaced', () => {
    expect(
      takeoverLine({ ...run, day: 0, startsIn: 6, progress: [] }, false, '2026-12-01', TODAY),
    ).toBe('Your run planned for Wed 2 Dec is replaced.');
    expect(takeoverLine({ ...run, day: 1, progress: [0] }, false, '2026-12-01', TODAY)).toBe(
      'Your run is replaced and you start day 1 with everyone.',
    );
  });

  it('says nothing for a planned run with a workout that is over before the arena starts', () => {
    expect(
      takeoverLine(
        { ...run, day: 0, startsIn: 1, days: 7, progress: [] },
        true,
        '2026-12-05',
        TODAY,
      ),
    ).toBeNull();
  });

  it('names a planned run as replaced even when it has a workout', () => {
    expect(
      takeoverLine({ ...run, day: 0, startsIn: 1, progress: [] }, true, '2026-12-01', TODAY),
    ).toBe('Your run planned for Fri 27 Nov is replaced.');
  });

  it('says nothing without a run of yours, or when yours is over before the arena starts', () => {
    expect(takeoverLine(null, false, '2026-12-01', TODAY)).toBeNull();
    expect(takeoverLine(run, true, '2026-12-07', TODAY)).toBeNull();
    expect(takeoverLine(run, true, '2026-12-06', TODAY)).not.toBeNull();
  });
});
