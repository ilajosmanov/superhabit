import { describe, expect, it } from 'vite-plus/test';

import { fit, needsCopy, shareRows } from './share-targets';

describe('fitting a take to where it goes', () => {
  it('sends a Story of up to 20 s whole, and the last 20 s of a longer one', () => {
    expect(fit('story', 19.9)).toEqual({ ok: true });
    expect(fit('story', 20)).toEqual({ ok: true });
    expect(fit('story', 20.1)).toEqual({ ok: true, keep: 20, note: 'Last 20 s' });
  });

  it('refuses a Reel under 3 s, sends one of up to 60 s whole, and the last 60 s of a longer one', () => {
    expect(fit('reel', 2.9)).toEqual({ ok: false, note: 'Under 3 s' });
    expect(fit('reel', 3)).toEqual({ ok: true });
    expect(fit('reel', 60)).toEqual({ ok: true });
    expect(fit('reel', 61)).toEqual({ ok: true, keep: 60, note: 'Last 60 s' });
  });

  it('sends anything whole to the share sheet', () => {
    expect(fit('more', 2)).toEqual({ ok: true });
    expect(fit('more', 600)).toEqual({ ok: true });
  });

  it('keeps the limit when the length is not known yet, so the copy trims if it must', () => {
    expect(fit('story', 0)).toEqual({ ok: true, keep: 20 });
    expect(fit('reel', Number.NaN)).toEqual({ ok: true, keep: 60 });
  });
});

describe('whether a copy is made', () => {
  it('copies for the mark or a trim, and sends a paid take that fits as it is', () => {
    expect(needsCopy(fit('story', 10), true)).toBe(true);
    expect(needsCopy(fit('story', 43), false)).toBe(true);
    expect(needsCopy(fit('reel', 10), false)).toBe(false);
    expect(needsCopy(fit('more', 600), false)).toBe(false);
  });
});

describe('the share menu', () => {
  it('offers Instagram only when it is on the phone, and says why a row is off or trimmed', () => {
    expect(shareRows(2, true)).toEqual([
      { target: 'story', title: 'Instagram Story', note: undefined, enabled: true },
      { target: 'reel', title: 'Instagram Reel', note: 'Under 3 s', enabled: false },
      { target: 'more', title: 'More…', note: undefined, enabled: true },
    ]);
    expect(shareRows(43, true)[0]).toMatchObject({ note: 'Last 20 s', enabled: true });
    expect(shareRows(43, false)).toEqual([
      { target: 'more', title: 'More…', note: undefined, enabled: true },
    ]);
  });
});
