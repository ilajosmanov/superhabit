import { describe, expect, it } from 'vite-plus/test';

import { season, type Entry } from './karma';

const trained = (month: string, days: number) =>
  Array.from({ length: days }, (_, i) => ({
    on: `${month}-${String(i + 1).padStart(2, '0')}`,
    karma: 10,
  }));
const staked = (on: string, stake: number, paid: [string, number] | null = null): Entry => ({
  on,
  stake,
  paid: paid && { on: paid[0], karma: paid[1], atOnce: false },
});
const gift = (on: string, karma: number) => staked(on, 0, [on, karma]);

describe('season', () => {
  it('starts a new account at 10 and adds 10 a proven day plus arena payouts', () => {
    expect(season(trained('2026-11', 12), [gift('2026-11-20', 40)], '2026-11-30')).toEqual({
      free: 170,
      reserved: 0,
      tier: 'bronze',
      droppedFrom: null,
    });
  });

  it('ignores months before the first season', () => {
    expect(season(trained('2026-10', 30), [], '2026-11-30').free).toBe(10);
    expect(season(trained('2026-10', 30), [], '2026-10-31').free).toBe(10);
  });

  it('takes a stake from free karma the day it is staked and reserves it until its payout lands', () => {
    const joined = [staked('2026-11-05', 30)];
    expect(season(trained('2026-11', 4), joined, '2026-11-30')).toMatchObject({
      free: 20,
      reserved: 30,
    });
    const won = [staked('2026-11-05', 30, ['2026-11-12', 60])];
    expect(season(trained('2026-11', 4), won, '2026-11-30')).toMatchObject({
      free: 80,
      reserved: 0,
    });
  });

  it('lifts free karma back to 10 on a lost stake, and on the next proven day', () => {
    const lost = [staked('2026-11-02', 10, ['2026-11-05', 0])];
    expect(season([], [staked('2026-11-02', 10)], '2026-11-30').free).toBe(0);
    expect(season([], lost, '2026-11-30').free).toBe(10);
    expect(season([], [staked('2026-11-02', 10, ['2026-11-05', 20])], '2026-11-30').free).toBe(20);
    expect(season(trained('2026-11', 6).slice(5), lost, '2026-11-30').free).toBe(20);
  });

  it('applies payouts before stakes on one date', () => {
    const sameDay = [staked('2026-11-02', 10, ['2026-11-05', 0]), staked('2026-11-05', 10)];
    expect(season([], sameDay, '2026-11-30')).toMatchObject({ free: 0, reserved: 10 });
  });

  it('pays same-day gains largest first, whatever order the rows come in', () => {
    const lost = staked('2026-11-02', 5, ['2026-11-06', 0]);
    const refunded = {
      ...staked('2026-11-03', 5),
      paid: { on: '2026-11-06', karma: 5, atOnce: true },
    };
    expect(season([], [lost, refunded], '2026-11-30').free).toBe(10);
    expect(season([], [refunded, lost], '2026-11-30').free).toBe(10);
  });

  it('drops a gold month to silver at 300 next month', () => {
    const gold = [gift('2026-11-30', 800)];
    const earned = [...trained('2026-11', 30), ...trained('2026-12', 2)];
    expect(season(earned, gold, '2026-11-30').tier).toBe('gold');
    expect(season(earned, gold, '2026-12-31')).toEqual({
      free: 320,
      reserved: 0,
      tier: 'silver',
      droppedFrom: 'gold',
    });
  });

  it('keeps bronze at bronze, restarting at 100 without a drop', () => {
    expect(season(trained('2026-11', 3), [], '2026-12-31')).toMatchObject({
      free: 100,
      tier: 'bronze',
      droppedFrom: null,
    });
  });

  it('drops silver to bronze at 100, and carries each reset through an empty month', () => {
    const silver = trained('2026-11', 30);
    expect(season(silver, [], '2026-12-31')).toMatchObject({ free: 100, droppedFrom: 'silver' });
    expect(season(silver, [], '2027-01-31')).toMatchObject({ free: 100, droppedFrom: null });
  });

  it('leaves a stake reserved through the reset, counting it toward the tier, and adds its payout on top when it lands', () => {
    const silver = [gift('2026-11-10', 340)];
    const stake = (paid: [string, number] | null) => [...silver, staked('2026-11-28', 50, paid)];
    expect(season([], stake(null), '2026-11-30')).toMatchObject({
      free: 300,
      reserved: 50,
      tier: 'silver',
    });
    expect(season([], stake(null), '2026-12-31')).toEqual({
      free: 100,
      reserved: 50,
      tier: 'bronze',
      droppedFrom: 'silver',
    });
    expect(season([], stake(['2026-12-05', 100]), '2026-12-31')).toMatchObject({
      free: 200,
      reserved: 0,
    });
    expect(season([], stake(['2026-12-05', 0]), '2026-12-31')).toMatchObject({ free: 100 });
    expect(season([], stake(['2026-12-05', 50]), '2026-12-31')).toMatchObject({ free: 150 });
  });

  it('starts gold at 300 after the reset with the stake still reserved: a win of 100 makes 400, a loss leaves 300', () => {
    const gold = [gift('2026-11-10', 990)];
    const stake = (paid: [string, number] | null) => [...gold, staked('2026-11-28', 50, paid)];
    expect(season([], stake(null), '2026-11-30')).toMatchObject({ free: 950, reserved: 50 });
    expect(season([], stake(null), '2026-12-31')).toMatchObject({
      free: 300,
      reserved: 50,
      tier: 'silver',
      droppedFrom: 'gold',
    });
    expect(season([], stake(['2026-12-05', 100]), '2026-12-31').free).toBe(400);
    expect(season([], stake(['2026-12-05', 0]), '2026-12-31').free).toBe(300);
  });

  it("counts a payout only from its day on the reader's phone, but a refund paid at once and every stake from today", () => {
    const start = [gift('2026-11-02', 90)];
    const later = [...start, staked('2026-11-10', 50, ['2026-11-12', 50])];
    expect(season([], later, '2026-11-11')).toMatchObject({ free: 50, reserved: 50 });
    expect(season([], later, '2026-11-12')).toMatchObject({ free: 100, reserved: 0 });
    const atOnce: Entry[] = [
      ...start,
      { on: '2026-11-10', stake: 50, paid: { on: '2026-11-12', karma: 50, atOnce: true } },
    ];
    expect(season([], atOnce, '2026-11-11')).toMatchObject({ free: 100, reserved: 0 });
    expect(season([], [...start, staked('2026-11-12', 50)], '2026-11-11')).toMatchObject({
      free: 50,
      reserved: 50,
    });
  });

  it('refunds a stake paid at once in the month its day turns, even when the reader is still in the month before', () => {
    const silver = [gift('2026-11-10', 340)];
    const left: Entry[] = [
      ...silver,
      { on: '2026-11-28', stake: 50, paid: { on: '2026-12-01', karma: 50, atOnce: true } },
    ];
    expect(season([], left, '2026-11-30')).toMatchObject({ free: 350, reserved: 0 });
    expect(season([], left, '2026-12-01')).toMatchObject({ free: 150, reserved: 0 });
  });

  it('lets the reset absorb a payout that landed before it', () => {
    const early = [gift('2026-11-10', 340), staked('2026-11-20', 50, ['2026-11-25', 100])];
    expect(season([], early, '2026-12-31')).toMatchObject({ free: 100, reserved: 0 });
  });
});
