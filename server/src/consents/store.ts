import { and, eq, gte, isNull, lt, notExists, sql } from 'drizzle-orm';

import type { Db } from '../db/db';
import { consentDeliveries, consents, user } from '../db/schema';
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

type ConsentChange = {
  kind: ConsentKind;
  policyVersion: string;
  granted: boolean;
  delivery?: { installId: string; sequence: number };
};

const delivered = (
  db: Db,
  userId: string,
  kind: ConsentKind,
  { installId, sequence }: NonNullable<ConsentChange['delivery']>,
) =>
  db
    .select({ sequence: consentDeliveries.sequence })
    .from(consentDeliveries)
    .where(
      and(
        eq(consentDeliveries.userId, userId),
        eq(consentDeliveries.installId, installId),
        eq(consentDeliveries.kind, kind),
        gte(consentDeliveries.sequence, sequence),
      ),
    );

export async function changeConsent(
  db: Db,
  bucket: R2Bucket,
  userId: string,
  change: ConsentChange,
) {
  const { kind, granted, delivery } = change;
  if (kind === 'traces' && granted && !(await sharesTraces(db, userId))) {
    if (!delivery || (await delivered(db, userId, kind, delivery)).length === 0)
      await dropTraces(db, bucket, userId);
  }
  const applied = await setConsent(db, userId, change);
  if (kind === 'traces' && !granted && (applied || !(await sharesTraces(db, userId))))
    await dropTraces(db, bucket, userId);
  return applied;
}

async function setConsent(
  db: Db,
  userId: string,
  { kind, policyVersion, granted, delivery }: ConsentChange,
) {
  const now = Date.now();
  const unapplied = delivery ? notExists(delivered(db, userId, kind, delivery)) : undefined;
  const inForce = and(
    eq(consents.userId, userId),
    eq(consents.kind, kind),
    isNull(consents.withdrawnAt),
  );
  const withdraw = db
    .update(consents)
    .set({ withdrawnAt: now })
    .where(
      and(inForce, unapplied, granted ? lt(consents.policyVersion, policyVersion) : undefined),
    );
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
      .where(
        and(eq(user.id, userId), unapplied, notExists(db.select().from(consents).where(inForce))),
      ),
  );
  if (!delivery) {
    if (granted) await db.batch([withdraw, grant]);
    else await withdraw;
    return true;
  }
  const remember = db
    .insert(consentDeliveries)
    .select(
      db
        .select({
          userId: user.id,
          installId: sql<string>`${delivery.installId}`.as('install_id'),
          kind: sql<ConsentKind>`${kind}`.as('kind'),
          sequence: sql<number>`${delivery.sequence}`.as('sequence'),
        })
        .from(user)
        .where(and(eq(user.id, userId), unapplied)),
    )
    .onConflictDoUpdate({
      target: [consentDeliveries.userId, consentDeliveries.installId, consentDeliveries.kind],
      set: { sequence: delivery.sequence },
    })
    .returning();
  const saved = granted
    ? (await db.batch([withdraw, grant, remember]))[2]
    : (await db.batch([withdraw, remember]))[1];
  return saved.length > 0;
}
