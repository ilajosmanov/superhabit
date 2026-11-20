import { describe, expect, it } from 'vite-plus/test';

import { shareRows } from './share-targets';

describe('the share menu', () => {
  it('turns off a Reel under 3 s', () => {
    expect(shareRows(2, true)).toEqual([
      { target: 'story', title: 'Instagram Story', note: undefined, enabled: true },
      { target: 'reel', title: 'Instagram Reel', note: 'Under 3 s', enabled: false },
      { target: 'more', title: 'More…', note: undefined, enabled: true },
    ]);
    expect(shareRows(43, true).every((row) => row.enabled && !row.note)).toBe(true);
  });

  it('still shows Instagram without it on the phone, turned off, so people learn they could post there', () => {
    expect(shareRows(43, false)).toEqual([
      { target: 'story', title: 'Instagram Story', note: 'Not installed', enabled: false },
      { target: 'reel', title: 'Instagram Reel', note: 'Not installed', enabled: false },
      { target: 'more', title: 'More…', note: undefined, enabled: true },
    ]);
  });

  it('leaves Instagram on until the phone says whether it is there', () => {
    expect(shareRows(43, null).every((row) => row.enabled && !row.note)).toBe(true);
  });

  it('allows a Reel before the length is known', () => {
    expect(shareRows(0, true)[1]).toMatchObject({ enabled: true });
    expect(shareRows(Number.NaN, true)[1]).toMatchObject({ enabled: true });
  });
});
