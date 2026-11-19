import { describe, expect, it } from 'vite-plus/test';

import { shareRows } from './share-targets';

describe('the share menu', () => {
  it('offers Instagram only when it is on the phone, and turns off a Reel under 3 s', () => {
    expect(shareRows(2, true)).toEqual([
      { target: 'story', title: 'Instagram Story', note: undefined, enabled: true },
      { target: 'reel', title: 'Instagram Reel', note: 'Under 3 s', enabled: false },
      { target: 'more', title: 'More…', note: undefined, enabled: true },
    ]);
    expect(shareRows(43, true).every((row) => row.enabled && !row.note)).toBe(true);
    expect(shareRows(43, false)).toEqual([
      { target: 'more', title: 'More…', note: undefined, enabled: true },
    ]);
  });

  it('allows a Reel before the length is known', () => {
    expect(shareRows(0, true)[1]).toMatchObject({ enabled: true });
    expect(shareRows(Number.NaN, true)[1]).toMatchObject({ enabled: true });
  });
});
