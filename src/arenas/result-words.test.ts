import { describe, expect, it } from 'vite-plus/test';

import type { Result } from './contract';
import { historyRow, resultWords } from './result-words';

const result = (over: Partial<Result> = {}): Result => ({
  id: 'r',
  name: 'Push-up ladder',
  plan: [],
  days: 14,
  dailyTotal: false,
  endless: false,
  public: true,
  startsOn: '2026-12-01',
  endedOn: '2026-12-14',
  cancelled: null,
  size: 8,
  place: null,
  outDay: null,
  left: false,
  stake: 50,
  payout: 133,
  pot: 400,
  winners: 3,
  ...over,
});

describe('results', () => {
  it('says you left, not that you missed a day, when you left after the start', () => {
    const gone = result({ outDay: 3, left: true, payout: 0 });
    expect(resultWords(gone)).toMatchObject({
      title: 'It ended without you',
      text: 'You left on day 3. Your 50 went to the pot.',
      bottom: 'LOST ON DAY 3',
    });
    expect(historyRow(gone, 'Dips').how).toBe('LEFT ON DAY 3');
  });

  it('splits the pot with the leftover destroyed', () => {
    expect(resultWords(result())).toMatchObject({
      title: 'You lasted all 14 days',
      text: '3 of 8 made it. The pot of 400 splits three ways.',
      num: '133',
      bottom: '+83 ON YOUR 50',
      when: 'ENDED MON 14 DEC',
    });
  });

  it('names a fixed arena won before its last day a last-one-standing win', () => {
    const early = result({ endedOn: '2026-12-03', winners: 1, payout: 400 });
    expect(resultWords(early)).toMatchObject({
      title: 'You are the last one standing',
      text: '8 started and you outlasted them all. The pot of 400 is yours.',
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

  it('tells a last-one-standing win apart from going out together and lasting to day 90', () => {
    const last = result({ days: 7, endless: true, place: 1, size: 6, pot: 300 });
    expect(resultWords({ ...last, outDay: 9, payout: 150, winners: 2 })).toMatchObject({
      title: 'You went out last, together',
      text: 'The last 2 of you all missed day 9, so you split the pot of 300.',
      num: '150',
    });
    expect(resultWords({ ...last, payout: 150, winners: 2 })).toMatchObject({
      title: 'You lasted to the end',
      text: '2 of 6 were still in on the last day, so you split the pot of 300.',
    });
    expect(resultWords({ ...last, place: 3, outDay: 4, payout: 0, winners: 2 }).text).toBe(
      'You missed day 4. The last 2 split the pot, your 50 with it.',
    );
  });

  it('says nobody lasted when everyone went out', () => {
    expect(resultWords(result({ outDay: 12, payout: 0, winners: 0 }))).toMatchObject({
      title: 'Nobody lasted',
      text: 'You missed day 12, and by the end so had everyone else. The pot of 400 goes nowhere.',
      num: '−50',
    });
  });

  it('gives stakes back when everyone made it', () => {
    expect(resultWords(result({ payout: 50, winners: 8 }))).toMatchObject({
      title: 'Everyone made it',
      num: '50',
    });
  });

  it('says who called it off', () => {
    const off = { payout: 50, endedOn: '2026-12-01', winners: 0 };
    expect(resultWords(result({ ...off, cancelled: 'you' }))).toMatchObject({
      title: 'You called it off',
      when: 'CANCELLED TUE 1 DEC',
      num: '50',
    });
    expect(resultWords(result({ ...off, cancelled: 'organizer' })).title).toBe('Called off');
    expect(resultWords(result({ ...off, size: 1, cancelled: 'tooFew' })).title).toBe(
      'Only you were left',
    );
    expect(historyRow(result({ ...off, cancelled: 'you' }), 'Dips').how).toBe(
      'CANCELLED · YOU CALLED IT OFF',
    );
  });

  it('shows the recorded payout after a merge made the roster look like everyone lasted', () => {
    const merged = result({ size: 2, winners: 2, payout: 75, pot: 150 });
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
    const last = { days: 7, endless: true, place: 1, payout: 300, winners: 1 };
    expect(historyRow(result({ ...last, size: 6 }), 'Plank')).toMatchObject({
      what: 'PLANK · 6 PEOPLE',
      how: 'LAST ONE STANDING · YOU WON',
      num: '+250',
    });
    expect(
      historyRow(result({ ...last, place: 2, size: 9, outDay: 7, payout: 0 }), 'Plank'),
    ).toMatchObject({ how: 'LAST ONE STANDING · 2ND OF 9', won: false, num: '−50' });
    expect(
      historyRow(result({ ...last, size: 9, outDay: 7, payout: 225, winners: 2 }), 'Plank'),
    ).toMatchObject({ how: 'LAST ONE STANDING · SHARED THE WIN', won: true, num: '+175' });
    expect(historyRow(result({ outDay: 3, payout: 0 }), 'Dips')).toMatchObject({
      how: 'OUT ON DAY 3',
      num: '−50',
    });
    expect(historyRow(result({ size: 15, payout: 50, winners: 15 }), 'Plank').how).toBe(
      'LASTED · ALL 15 MADE IT',
    );
  });

  it('gives a lone winner the whole pot in words, and tells the loser one person took it', () => {
    const base = {
      id: 'a',
      name: 'Squats',
      plan: [],
      days: 1,
      dailyTotal: false,
      endless: false,
      public: true,
      startsOn: '2026-11-22',
      endedOn: '2026-11-22',
      cancelled: null,
      size: 2,
      place: null,
      left: false,
      stake: 10,
      pot: 20,
      winners: 1,
    };
    expect(resultWords({ ...base, outDay: null, payout: 20 }).text).toBe(
      'Only you made it, out of 2. The whole pot of 20 is yours.',
    );
    expect(resultWords({ ...base, outDay: 1, payout: 0 }).text).toContain(
      '1 of 2 lasted to the end and took the pot, your 10 with it',
    );
  });
});
