import { eq } from 'drizzle-orm';
import { z } from 'zod';

import { readReport, type Report } from './report';
import { live, transact } from '@/storage/changes';
import { db, type Transaction } from '@/storage/database';
import { settings } from '@/storage/schema';

const KEY = 'coach';

const savedRow = z.object({ report: z.unknown(), started: z.record(z.string(), z.string()) });

export type Kept = { report: Report; started: Readonly<Record<string, string>> };

export function kept(): Kept | null {
  const row = savedRow.safeParse(
    db().select().from(settings).where(eq(settings.key, KEY)).get()?.value,
  );
  if (!row.success) return null;
  const report = readReport(row.data.report);
  return report && { report, started: row.data.started };
}

const write = (value: { report: Report; started: Record<string, string> }) =>
  transact((tx) =>
    tx
      .insert(settings)
      .values({ key: KEY, value })
      .onConflictDoUpdate({ target: settings.key, set: { value } })
      .run(),
  );

export const keepReport = (report: Report) => write({ report, started: {} });

export function keepStarted(suggestion: number, challengeId: string) {
  const now = kept();
  if (now) write({ report: now.report, started: { ...now.started, [suggestion]: challengeId } });
}

export const forgetReport = (tx: Transaction) =>
  tx.delete(settings).where(eq(settings.key, KEY)).run();

export const coachSnapshot = live<{ kept: Kept | null }>((was, { tables }) =>
  was && !tables.includes('settings') ? was : { kept: kept() },
);
