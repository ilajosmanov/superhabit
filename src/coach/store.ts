import { eq } from 'drizzle-orm';
import { z } from 'zod';

import { profileSchema, type Profile } from './profile';
import { readReport, type Report } from './report';
import { live, transact } from '@/storage/changes';
import { db, type Transaction } from '@/storage/database';
import { settings } from '@/storage/schema';

const KEY = 'coach';

const savedRow = z.object({
  report: z.unknown(),
  started: z.record(z.string(), z.string()),
  profile: profileSchema.nullable().catch(null),
  news: z.enum(['review', 'plan']).nullable().catch(null),
});

export type News = 'review' | 'plan';

export type Kept = {
  report: Report;
  started: Readonly<Record<string, string>>;
  profile: Profile | null;
  news: News | null;
};

export function kept(): Kept | null {
  const row = savedRow.safeParse(
    db().select().from(settings).where(eq(settings.key, KEY)).get()?.value,
  );
  if (!row.success) return null;
  const report = readReport(row.data.report);
  const { started, profile, news } = row.data;
  return report && { report, started, profile, news };
}

const write = (value: Kept) =>
  transact((tx) =>
    tx
      .insert(settings)
      .values({ key: KEY, value })
      .onConflictDoUpdate({ target: settings.key, set: { value } })
      .run(),
  );

export function keepReport(report: Report, news: News | null = null) {
  const now = kept();
  if (now && now.report.id > report.id) return false;
  write({ report, started: {}, profile: report.next?.profile ?? now?.profile ?? null, news });
  return true;
}

export function clearNews() {
  const now = kept();
  if (now?.news) write({ ...now, news: null });
}

export function keepStarted(suggestion: number, challengeId: string) {
  const now = kept();
  if (now) write({ ...now, started: { ...now.started, [suggestion]: challengeId } });
}

export const forgetReport = (tx: Transaction) =>
  tx.delete(settings).where(eq(settings.key, KEY)).run();

export const coachSnapshot = live<{ kept: Kept | null }>((was, { tables }) =>
  was && !tables.includes('settings') ? was : { kept: kept() },
);
