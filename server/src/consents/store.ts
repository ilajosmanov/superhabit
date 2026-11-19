import { and, eq, isNull, lt, notExists, sql } from 'drizzle-orm';

import type { Db } from '../db/db';
import { consents, user } from '../db/schema';
import { dropTraces, sharesTraces } from '../traces/store';

export type ConsentKind = (typeof consents.$inferSelect)['kind'];

export const consentsInForce = (db: Db, userId: string) =>
  db
    .select({
      kind: consents.kind,
      policyVersion: consents.policyVersion,
      grantedAt: consents.grantedAt,
    })
    .from(consents)
    .where(and(eq(consents.userId, userId), isNull(consents.withdrawnAt)));

type ConsentChange = { kind: ConsentKind; policyVersion: string; granted: boolean };

export async function changeConsent(
  db: Db,
  bucket: R2Bucket,
  userId: string,
  change: ConsentChange,
) {
  if (change.kind === 'traces' && change.granted && !(await sharesTraces(db, userId))) {
    await dropTraces(db, bucket, userId);
  }
  await setConsent(db, userId, change);
  if (change.kind === 'traces' && !change.granted) await dropTraces(db, bucket, userId);
}

async function setConsent(db: Db, userId: string, { kind, policyVersion, granted }: ConsentChange) {
  const now = Date.now();
  const inForce = and(
    eq(consents.userId, userId),
    eq(consents.kind, kind),
    isNull(consents.withdrawnAt),
  );
  const withdraw = db
    .update(consents)
    .set({ withdrawnAt: now })
    .where(granted ? and(inForce, lt(consents.policyVersion, policyVersion)) : inForce);
  if (!granted) return withdraw;
  const grant = db.insert(consents).select(
    db
      .select({
        id: sql<string>`${crypto.randomUUID()}`.as('id'),
        userId: user.id,
        kind: sql<ConsentKind>`${kind}`.as('kind'),
        policyVersion: sql<string>`${policyVersion}`.as('policy_version'),
        grantedAt: sql<number>`${now}`.as('granted_at'),
        withdrawnAt: sql<null>`null`.as('withdrawn_at'),
      })
      .from(user)
      .where(and(eq(user.id, userId), notExists(db.select().from(consents).where(inForce)))),
  );
  return db.batch([withdraw, grant]);
}
