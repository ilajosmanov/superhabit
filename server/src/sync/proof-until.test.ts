import * as Sentry from '@sentry/cloudflare';
import { describe, expect, it, vi } from 'vite-plus/test';

import { proofUntil } from './proof-until';

vi.mock('@sentry/cloudflare', async (original) => ({
  ...(await original<typeof Sentry>()),
  captureMessage: vi.fn(),
}));

describe('proofUntil', () => {
  it('gives noon next day by the offset the phone sent for a zone it cannot read, and reports the zone once', () => {
    expect(proofUntil('2026-11-01', 'Mars/Olympus_Mons', -300)).toBe(
      Date.parse('2026-11-02T17:00:00Z'),
    );
    expect(Sentry.captureMessage).toHaveBeenCalledOnce();
    expect(vi.mocked(Sentry.captureMessage).mock.calls[0]?.[1]).toMatchObject({
      extra: { zone: 'Mars/Olympus_Mons' },
    });
  });
});
