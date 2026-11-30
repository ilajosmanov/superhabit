import { and, asc, eq } from 'drizzle-orm';
import { z } from 'zod';

import { adopt } from './adopt';
import {
  account,
  inAccountFolder,
  LOCAL,
  LOCAL_ID,
  writeAccount,
  type Account,
} from '@/storage/account';
import { deleteAccountFiles } from '@/storage/set-files';
import { live, transact } from '@/storage/changes';
import { clearDatabase } from '@/storage/clear';
import { POLICY_VERSION, sharing, writeSharing, type Sharing } from '@/storage/consent';
import { db, type Transaction } from '@/storage/database';
import { installId, writeInstallId } from '@/storage/install';
import { enqueue } from '@/storage/outbox';
import { cloudVideos, outbox, settings } from '@/storage/schema';
import { warn } from '@/lib/log';

const PAID = 'paid';

export type Plan = {
  id: 'yearly' | 'monthly';
  price: string;
  perMonth: string | null;
  trialDays: number | null;
};

export type Pro = {
  plan: Plan['id'] | null;
  trial: boolean;
  until: string | null;
  renews: boolean;
  manage: string | null;
};

export const isPaid = () => pro() !== null;

const savedPro = z.object({
  plan: z.enum(['yearly', 'monthly']).nullable(),
  trial: z.boolean(),
  until: z.string().nullable(),
  renews: z.boolean(),
  manage: z.string().nullable(),
});

export type VideoBackup = { on: boolean; mobileData: boolean };

const BACKUP = 'videoBackup';
const DELETE_ON = 'videosDeleteOn';
const STALE_CACHE = 'videoCacheStale';
const savedBackup = z.object({ on: z.boolean(), mobileData: z.boolean() });

const setting = (key: string) => db().select().from(settings).where(eq(settings.key, key)).get();

function writeSetting(tx: Transaction, key: string, value: object | number | null) {
  if (value === null) tx.delete(settings).where(eq(settings.key, key)).run();
  else
    tx.insert(settings)
      .values({ key, value })
      .onConflictDoUpdate({ target: settings.key, set: { value } })
      .run();
}

const keepSetting = (key: string, value: object | number | null) =>
  transact((tx) => writeSetting(tx, key, value));

export function pro(): Pro | null {
  const row = setting(PAID);
  return row ? savedPro.parse(row.value) : null;
}

export function keepPro(next: Pro | null): void {
  if (JSON.stringify(pro()) !== JSON.stringify(next)) keepSetting(PAID, next);
}

export function videoBackup(): VideoBackup {
  const row = setting(BACKUP);
  return row ? savedBackup.parse(row.value) : { on: false, mobileData: false };
}

export function keepVideoBackup(next: VideoBackup) {
  const was = videoBackup();
  transact((tx) => {
    writeSetting(tx, BACKUP, next);
    if (next.on !== was.on)
      enqueue(tx, { entity: 'video_backup', entityId: 'mine', op: 'set', data: { on: next.on } });
  });
}

export const writePulledBackup = (tx: Transaction, on: boolean) =>
  writeSetting(tx, BACKUP, { ...videoBackup(), on });

export function videosDeleteOn(): number | null {
  const row = setting(DELETE_ON);
  return row ? z.number().parse(row.value) : null;
}

export const keepVideosDeleteOn = (at: number | null) => keepSetting(DELETE_ON, at);

export type CloudTake = typeof cloudVideos.$inferSelect;

export const cloudVideoRows = (): CloudTake[] => db().select().from(cloudVideos).all();

export const keepCloudVideo = (row: typeof cloudVideos.$inferInsert) =>
  transact((tx) => tx.insert(cloudVideos).values(row).onConflictDoNothing().run());

export const writeVideoCacheStale = (tx: Transaction) => writeSetting(tx, STALE_CACHE, 1);

function writeNoCloudVideos(tx: Transaction) {
  tx.delete(cloudVideos).run();
  writeSetting(tx, DELETE_ON, null);
  writeVideoCacheStale(tx);
}

export const forgetCloudVideos = () => transact(writeNoCloudVideos);

export function forgetVideoBackup(tx: Transaction) {
  writeNoCloudVideos(tx);
  writeSetting(tx, BACKUP, null);
}

export const videoCacheStale = () => setting(STALE_CACHE) !== undefined;

export const keepVideoCacheFresh = () => keepSetting(STALE_CACHE, null);

export type CloudVideos = {
  backup: VideoBackup;
  deleteOn: number | null;
  takes: readonly CloudTake[];
};

export const takeKey = (setId: string, take: number) => `${setId}:${take}`;

const cloudVideosNow = (): CloudVideos => ({
  backup: videoBackup(),
  deleteOn: videosDeleteOn(),
  takes: cloudVideoRows(),
});

export const ADS_POLICY_VERSION = '2026-11-22';

export type ConsentKind = 'traces' | 'ads';

const ADS = 'ads';
const savedAds = z.object({ granted: z.boolean(), policyVersion: z.string() });

function adsAnswer() {
  const row = setting(ADS);
  return row ? savedAds.parse(row.value) : null;
}

export function adsGiven(): boolean {
  const answer = adsAnswer();
  return answer?.granted === true && answer.policyVersion === ADS_POLICY_VERSION;
}

export const adsAnswered = () => adsAnswer() !== null;

const adsNo = () => {
  const answer = adsAnswer();
  return answer?.granted === false ? answer : null;
};

export function forgetAds(tx: Transaction) {
  if (!adsNo()) writeSetting(tx, ADS, null);
}

export const accountSnapshot = live<{
  account: Account | null;
  sharing: Sharing | null;
  ads: boolean;
  paid: boolean;
  pro: Pro | null;
  videos: CloudVideos;
}>((was, { tables }) => {
  if (was && !tables.includes('settings') && !tables.includes('cloudVideos')) return was;
  const details = pro();
  return {
    account: account(),
    sharing: sharing(),
    ads: adsGiven(),
    paid: details !== null,
    pro: details,
    videos: cloudVideosNow(),
  };
});

export function keepAccount(next: Account) {
  transact((tx) => writeAccount(tx, next));
}

export const accountOf = (user: {
  id: string;
  name: string;
  image?: string | null;
  isAnonymous?: boolean | null;
}): Account => ({
  id: user.id,
  name: user.name,
  image: user.image ?? null,
  anonymous: user.isAnonymous === true,
});

export function replacing(next: Account): string | null {
  const kept = account();
  return kept && !kept.anonymous && kept.id !== next.id ? kept.name : null;
}

let signIns = 0;
let crossed = false;

export const crossCookie = () => {
  crossed = true;
};

export const uncrossCookie = () => {
  crossed = false;
  signIns += 1;
};

export const cookieCrossed = () => crossed;

export async function keepSignIn(next: Account) {
  await adopt(account()?.id ?? LOCAL_ID, next, uncrossCookie);
}

export const sessionNow = () => `${account()?.id}:${signIns}`;

export function markSignedOut() {
  const kept = account();
  if (!kept) return;
  transact((tx) => writeAccount(tx, { ...kept, signedOut: true }));
}

function clear(install: string | null) {
  const no = adsNo();
  transact((tx) => {
    clearDatabase(tx);
    writeAccount(tx, LOCAL);
    writeVideoCacheStale(tx);
    if (install) writeInstallId(tx, install);
    if (no) writeSetting(tx, ADS, no);
  });
}

export async function replaceAccount(next: Account) {
  await inAccountFolder(async () => clear(installId()));
  await keepSignIn(next);
}

export const forgetAccount = () =>
  inAccountFolder(async () => {
    const kept = account();
    try {
      if (kept) deleteAccountFiles(kept.id);
    } catch (error) {
      // shortcut: a folder that couldn't be deleted stays; sweep folders of deleted accounts if this is
      // ever seen in logs. The database still goes: kept, a deleted account's data would sync up again.
      warn('account', 'could not delete the files', error);
    }
    clear(null);
  });

const consentKind = z.enum(['traces', 'ads']);
const consentRows = eq(outbox.entity, 'consent');
const rowsFor = (kind: ConsentKind) => and(consentRows, eq(outbox.entityId, kind));

export const consentQueued = (kind: ConsentKind) =>
  db().select({ id: outbox.id }).from(outbox).where(rowsFor(kind)).get() !== undefined;

export const withdrawalQueued = (kind: ConsentKind) =>
  db()
    .select({ id: outbox.id })
    .from(outbox)
    .where(and(rowsFor(kind), eq(outbox.op, 'withdraw')))
    .get() !== undefined;

export function nextConsent() {
  const row = db().select().from(outbox).where(consentRows).orderBy(asc(outbox.id)).get();
  if (!row) return null;
  const { policyVersion } = z.object({ policyVersion: z.string() }).parse(row.payload);
  return {
    id: row.id,
    kind: consentKind.parse(row.entityId),
    policyVersion,
    granted: z.enum(['grant', 'withdraw']).parse(row.op) === 'grant',
  };
}

export const acknowledgeConsent = (id: number) =>
  transact((tx) =>
    tx
      .delete(outbox)
      .where(and(consentRows, eq(outbox.id, id)))
      .run(),
  );

export const keepSharing = (answer: Sharing) => transact((tx) => writeSharing(tx, answer));

export type ConsentAnswers = Partial<Record<ConsentKind, boolean>>;

export function keepConsentAnswers({ traces, ads }: ConsentAnswers) {
  const withdrawAds = ads === false && adsAnswer()?.granted === true;
  transact((tx) => {
    const queue = (kind: ConsentKind, policyVersion: string, granted: boolean) => {
      tx.delete(outbox)
        .where(and(rowsFor(kind), granted ? eq(outbox.op, 'grant') : undefined))
        .run();
      enqueue(tx, {
        entity: 'consent',
        entityId: kind,
        op: granted ? 'grant' : 'withdraw',
        data: { policyVersion },
      });
    };
    if (traces !== undefined) {
      writeSharing(tx, { traces, policyVersion: POLICY_VERSION });
      queue('traces', POLICY_VERSION, traces);
    }
    if (ads !== undefined) {
      writeSetting(tx, ADS, { granted: ads, policyVersion: ADS_POLICY_VERSION });
      if (ads || withdrawAds) queue('ads', ADS_POLICY_VERSION, ads);
    }
  });
}
