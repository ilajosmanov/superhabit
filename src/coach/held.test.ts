import { describe, expect, it } from 'vite-plus/test';

import { atLimit, held } from './held';

describe('the mark an exercise shows', () => {
  it('stays where it was when no set of the month went to the limit', () => {
    expect(held(6, 7, atLimit({ limitSet: null }))).toBe(7);
  });

  it('drops to the month when a set went to the limit: a test, or a set that fell short', () => {
    expect(held(11, 13, atLimit({ limitSet: 11 }))).toBe(11);
  });

  it('rises with a higher goal and starts from the first month', () => {
    expect(held(18, 16, false)).toBe(18);
    expect(held(8, null, false)).toBe(8);
  });
});
