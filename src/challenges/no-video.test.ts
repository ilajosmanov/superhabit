import { describe, expect, it } from 'vite-plus/test';

import { noVideoWords } from './no-video';

describe('a set without its video', () => {
  it('says the video went after 30 days only once the phone would have deleted it', () => {
    const filmed = new Date(2026, 9, 10, 12).getTime();
    expect(noVideoWords(filmed, '2026-11-09', false)).toBe('NO VIDEO');
    expect(noVideoWords(filmed, '2026-11-10', false)).toBe('VIDEO GONE AFTER 30 DAYS');
  });

  it('never calls a take gone while the cloud keeps it, as when signed out', () => {
    const filmed = new Date(2026, 9, 10, 12).getTime();
    expect(noVideoWords(filmed, '2026-11-22', true)).toBe('NO VIDEO');
  });
});
