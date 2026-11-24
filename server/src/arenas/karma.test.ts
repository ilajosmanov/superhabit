import { describe, expect, it } from 'vite-plus/test';

import { lastDayOf, season } from './karma';

const moves = (entries: Record<string, { days?: number; net?: number }>) =>
  new Map(Object.entries(entries).map(([m, { days = 0, net = 0 }]) => [m, { days, net }]));

describe('season', () => {
  it('starts the first season at 0 and adds 10 a proven day plus arena results', () => {
    expect(season(moves({ '2026-11': { days: 12, net: 40 } }), '2026-11')).toEqual({
      balance: 160,
      tier: 'bronze',
      droppedFrom: null,
    });
  });

  it('ignores months before the first season', () => {
    expect(season(moves({ '2026-10': { days: 30 } }), '2026-11').balance).toBe(0);
  });

  it('drops a gold month to silver at 300 next month', () => {
    const gold = moves({ '2026-11': { days: 30, net: 800 }, '2026-12': { days: 2 } });
    expect(season(gold, '2026-11').tier).toBe('gold');
    expect(season(gold, '2026-12')).toEqual({ balance: 320, tier: 'silver', droppedFrom: 'gold' });
  });

  it('keeps bronze at bronze, restarting at 100 without a drop', () => {
    expect(season(moves({ '2026-11': { days: 3 } }), '2026-12')).toEqual({
      balance: 100,
      tier: 'bronze',
      droppedFrom: null,
    });
  });

  it('drops silver to bronze at 100, and carries each reset through an empty month', () => {
    const silver = moves({ '2026-11': { days: 31 } });
    expect(season(silver, '2026-12')).toEqual({
      balance: 100,
      tier: 'bronze',
      droppedFrom: 'silver',
    });
    expect(season(silver, '2027-01')).toEqual({ balance: 100, tier: 'bronze', droppedFrom: null });
  });

  it('lands an arena crossing the reset in the month it ended', () => {
    const crossing = moves({ '2026-11': { days: 31 }, '2026-12': { net: 100 } });
    expect(season(crossing, '2026-11').balance).toBe(310);
    expect(season(crossing, '2026-12')).toEqual({
      balance: 200,
      tier: 'bronze',
      droppedFrom: 'silver',
    });
  });

  it('knows the last day of a month', () => {
    expect(lastDayOf('2027-02')).toBe('2027-02-28');
    expect(lastDayOf('2026-12')).toBe('2026-12-31');
  });

  it('never lets a balance fall below 0 when a season starts lower than the stakes lost', () => {
    const lost = moves({
      '2026-11': { days: 31 },
      '2026-12': { net: -150 },
      '2027-01': { days: 1 },
    });
    expect(season(lost, '2026-12').balance).toBe(0);
    expect(season(lost, '2027-01').balance).toBe(110);
  });
});
