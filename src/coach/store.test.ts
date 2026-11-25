import { beforeEach, describe, expect, it, vi } from 'vite-plus/test';

import { FULL, FULL_NEXT, MINIMAL, REVIEW_ONLY } from './__fixtures__/reports';
import { kept, keepReport, keepStarted } from './store';
import { db, migrateDatabase } from '@/storage/__fixtures__/database';
import { settings } from '@/storage/schema';

vi.mock('@/storage/database', () => import('@/storage/__fixtures__/database'));

beforeEach(async () => {
  await migrateDatabase();
  db().delete(settings).run();
});

describe('the kept report', () => {
  it('reads back the report it kept, with no suggestion started', () => {
    expect(kept()).toBeNull();
    keepReport(FULL);
    expect(kept()).toEqual({ report: FULL, started: {}, profile: FULL_NEXT.profile, news: null });
  });

  it('counts a kept report that no longer reads as a report as none', () => {
    keepReport(FULL);
    db()
      .update(settings)
      .set({
        value: { report: { ...FULL, next: { ...FULL_NEXT, suggestions: [] } }, started: {} },
      })
      .run();
    expect(kept()).toBeNull();
  });

  it('remembers which suggestions were started until a new report replaces it', () => {
    keepReport(FULL);
    keepStarted(0, 'c1');
    keepStarted(2, 'c3');
    expect(kept()?.started).toEqual({ 0: 'c1', 2: 'c3' });
    keepReport(MINIMAL);
    expect(kept()?.started).toEqual({});
  });

  it('remembers the answers of the last plan through a new review without one, until a new plan', () => {
    expect(kept()?.profile ?? null).toBeNull();
    keepReport(REVIEW_ONLY);
    expect(kept()?.profile).toBeNull();
    keepReport(FULL);
    keepReport(REVIEW_ONLY);
    expect(kept()?.profile).toEqual(FULL_NEXT.profile);
    keepReport(MINIMAL);
    expect(kept()?.profile).toEqual(MINIMAL.next?.profile);
  });

  it('reads a report kept before answers were remembered', () => {
    db()
      .insert(settings)
      .values({ key: 'coach', value: { report: FULL, started: {} } })
      .run();
    expect(kept()).toEqual({ report: FULL, started: {}, profile: null, news: null });
  });
});
