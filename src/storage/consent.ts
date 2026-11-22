import { eq } from 'drizzle-orm';

import { db, type Transaction } from './database';
import { settings } from './schema';

const KEY = 'consent';

export type Sharing = { traces: boolean; policyVersion: string };

const sharingRows = () => db().select().from(settings).where(eq(settings.key, KEY));

export function readSharing(value: unknown): Sharing | null {
  if (typeof value !== 'object' || value === null) return null;
  if (!('traces' in value && 'policyVersion' in value)) return null;
  const { traces, policyVersion } = value;
  if (typeof traces !== 'boolean' || typeof policyVersion !== 'string') return null;
  return { traces, policyVersion };
}

export const sharing = () => readSharing(sharingRows().get()?.value);

export function writeSharing(tx: Transaction, value: Sharing) {
  tx.insert(settings)
    .values({ key: KEY, value })
    .onConflictDoUpdate({ target: settings.key, set: { value } })
    .run();
}

export function forgetSharing(tx: Transaction) {
  tx.delete(settings).where(eq(settings.key, KEY)).run();
}

export const POLICY_VERSION = '2026-11-22';

export const answerOf = (answer: Sharing | null) =>
  answer?.policyVersion === POLICY_VERSION ? answer.traces : null;

export const answerNow = () => answerOf(sharing());

export const consentsGiven = (): string[] => (answerNow() ? [`traces@${POLICY_VERSION}`] : []);

export const coversTraces = (consent: readonly string[]) =>
  consent.some((given) => given.startsWith('traces@'));
