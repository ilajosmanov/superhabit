import { and, eq } from 'drizzle-orm';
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
import { sharing, writeSharing, type Sharing } from '@/storage/consent';
import { db, type Transaction } from '@/storage/database';
import { installId, writeInstallId } from '@/storage/install';
import { enqueue } from '@/storage/outbox';
import { cloudVideos, outbox, settings } from '@/storage/schema';
import { warn } from '@/lib/log';

const PAID = 'paid';
const SYNC_UPLOAD_LIMIT = 'syncUploadLimit';
const savedUploadLimit = z.object({ owner: z.string(), retryAt: z.int().positive() });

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

export function uploadRetryAt(owner: string): number {
  const limit = savedUploadLimit.safeParse(setting(SYNC_UPLOAD_LIMIT)?.value);
  return limit.success && limit.data.owner === owner ? limit.data.retryAt : 0;
}

export const keepUploadLimit = (owner: string, retryAt: number) =>
  keepSetting(SYNC_UPLOAD_LIMIT, { owner, retryAt });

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

const queuedWithdrawal = (kind: ConsentKind) =>
  and(eq(outbox.entity, 'consent'), eq(outbox.entityId, kind));

export function keepSharing(answer: Sharing) {
  transact((tx) => writeSharing(tx, answer));
}

function writeAnswer(tx: Transaction, kind: ConsentKind, granted: boolean, policyVersion: string) {
  if (kind === 'traces') writeSharing(tx, { traces: granted, policyVersion });
  else writeSetting(tx, ADS, { granted, policyVersion });
}

export function keepGrant(kind: ConsentKind, policyVersion: string) {
  transact((tx) => {
    writeAnswer(tx, kind, true, policyVersion);
    tx.delete(outbox).where(queuedWithdrawal(kind)).run();
  });
}

const withdrawal = (tx: Transaction, kind: ConsentKind, policyVersion: string) =>
  enqueue(tx, { entity: 'consent', entityId: kind, op: 'withdraw', data: { policyVersion } });

export function keepWithdrawal(kind: ConsentKind, policyVersion: string) {
  transact((tx) => {
    writeAnswer(tx, kind, false, policyVersion);
    withdrawal(tx, kind, policyVersion);
  });
}

export const keepDecline = (kind: ConsentKind, policyVersion: string) =>
  transact((tx) => writeAnswer(tx, kind, false, policyVersion));

export const queueWithdrawal = (kind: ConsentKind, policyVersion: string) =>
  transact((tx) => withdrawal(tx, kind, policyVersion));

export const withdrawalQueued = (kind: ConsentKind) =>
  db().select({ id: outbox.id }).from(outbox).where(queuedWithdrawal(kind)).get() !== undefined;

export const dropWithdrawal = (kind: ConsentKind) =>
  transact((tx) => tx.delete(outbox).where(queuedWithdrawal(kind)).run());
