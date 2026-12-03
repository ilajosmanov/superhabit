import { describe, expect, it } from 'vite-plus/test';

import { detail } from './__fixtures__/arenas';
import { endingNote, rematch, sizeFor, stakeCap } from './new-arena';

describe('new arena', () => {
  it('starts another like a finished one with its challenge, length, stake, size and privacy', () => {
    const ended = detail({
      id: 'old',
      endless: true,
      public: false,
      stake: 50,
      size: 12,
      state: 'ended',
    });
    expect(rematch(ended, 640)).toMatchObject({
      pick: { entry: { id: 'old', name: 'Push-up ladder' }, challenge: { days: 14 } },
      endless: true,
      public: false,
      stake: 50,
      size: 12,
    });
    expect(rematch(ended, 30).stake).toBe(30);
  });

  it('keeps the people at 2 to 15, also for another like an arena only its organizer was in', () => {
    expect(rematch(detail({ size: 1, state: 'ended' }), 640).size).toBe(2);
    expect(sizeFor(1)).toBe(2);
    expect(sizeFor(40)).toBe(15);
  });

  it('tops the stake out at the free karma, in fives, and at the most anyone can stake', () => {
    expect(stakeCap(37)).toBe(35);
    expect(stakeCap(640)).toBe(100);
    expect(stakeCap(3)).toBe(0);
  });

  it('says how the picked ending pays out', () => {
    expect(endingNote(false, { days: 14, on: '2026-12-12' })).toBe(
      'Ends after 14 days, or sooner once one is left, who takes the pot. Everyone still in on Saturday 12 December splits it.',
    );
    expect(endingNote(true, { days: 14, on: '2027-02-25' })).toBe(
      'The challenge repeats until one is left, 90 days at most. The last one takes the pot.',
    );
  });
});
