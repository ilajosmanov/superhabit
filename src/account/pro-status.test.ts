import { describe, expect, it } from 'vite-plus/test';

import { proStatus } from './pro-status';

const pro = { plan: 'yearly', trial: false, renews: true, manage: null } as const;

describe('proStatus', () => {
  it('names the plan and gives the renewal date with its year', () => {
    const status = proStatus(
      { ...pro, until: '2027-11-25T10:00:00Z' },
      '2026-11-25',
      'Google Play',
    );
    expect(status.value).toBe('Yearly');
    expect(status.note).toMatch(/^Renews on .*2027\. Cancel any time in Google Play/);
  });

  it('says which plan a trial turns into and when', () => {
    const status = proStatus(
      { ...pro, plan: 'monthly', trial: true, until: '2026-11-28T10:00:00Z' },
      '2026-11-25',
      'Google Play',
    );
    expect(status.value).toBe('Trial · 3 days left');
    expect(status.note).toMatch(/^Monthly starts on .*2026 unless you cancel in Google Play\.$/);
  });

  it('warns that a cancelled plan ends', () => {
    const status = proStatus(
      { ...pro, renews: false, until: '2027-01-05T10:00:00Z' },
      '2026-11-25',
      'Google Play',
    );
    expect(status.note).toMatch(/^Ends on .*2027 and won't renew\.$/);
  });
});
