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
});

export type Kept = {
  report: Report;
  started: Readonly<Record<string, string>>;
  profile: Profile | null;
};

export function kept(): Kept | null {
  const row = savedRow.safeParse(
    db().select().from(settings).where(eq(settings.key, KEY)).get()?.value,
  );
  if (!row.success) return null;
  const report = readReport(row.data.report);
  return report && { report, started: row.data.started, profile: row.data.profile };
}

const write = (value: Kept) =>
  transact((tx) =>
    tx
      .insert(settings)
      .values({ key: KEY, value })
      .onConflictDoUpdate({ target: settings.key, set: { value } })
      .run(),
  );

export const keepReport = (report: Report) =>
  write({ report, started: {}, profile: report.next?.profile ?? kept()?.profile ?? null });

export function keepStarted(suggestion: number, challengeId: string) {
  const now = kept();
  if (now) write({ ...now, started: { ...now.started, [suggestion]: challengeId } });
}

export const forgetReport = (tx: Transaction) =>
  tx.delete(settings).where(eq(settings.key, KEY)).run();

export const coachSnapshot = live<{ kept: Kept | null }>((was, { tables }) =>
  was && !tables.includes('settings') ? was : { kept: kept() },
);
