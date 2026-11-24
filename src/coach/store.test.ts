import { beforeEach, describe, expect, it, vi } from 'vite-plus/test';

import { FULL, FULL_NEXT, MINIMAL } from './__fixtures__/reports';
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
    expect(kept()).toEqual({ report: FULL, started: {} });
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
    expect(kept()).toEqual({ report: MINIMAL, started: {} });
  });
});
