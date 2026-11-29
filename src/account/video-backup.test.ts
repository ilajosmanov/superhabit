import { Directory, File, Paths } from 'expo-file-system';
import { mkdirSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import { createActor } from 'xstate';

import {
  keepCloudVideo,
  keepPro,
  keepVideoBackup,
  keepVideosDeleteOn,
  takeKey,
  videoBackup,
  videoCacheStale,
  videosDeleteOn,
} from './store';
import { syncTurn } from './sync';
import {
  keepsOldVideo,
  backedUp,
  backups,
  backUpVideo,
  deleteCloudVideos,
  hearVideosDeleteOn,
  phoneOnlyVideos,
} from './video-backup';
import { db, migrateDatabase } from '@/storage/__fixtures__/database';
import { writeAccount } from '@/storage/account';
import { clearDatabase } from '@/storage/clear';
import { transact } from '@/storage/changes';
import { cloudVideos } from '@/storage/schema';

type Network = { type: string; isInternetReachable: boolean };
const fake = vi.hoisted(() => {
  const network: Network = { type: 'WIFI', isInternetReachable: true };
  return {
    network,
    put: vi.fn(async (_url: string) => ({ status: 200, body: '' })),
    cancelled: false,
    listeners: new Set<(state: { type: string }) => void>(),
    calls: new Array<string>(),
    answers: new Map<string, { status: number; data?: object }>(),
  };
});
vi.mock('expo-constants', () => ({ default: {} }));
vi.mock('expo-network', () => ({
  NetworkStateType: { CELLULAR: 'CELLULAR', WIFI: 'WIFI', ETHERNET: 'ETHERNET' },
  getNetworkStateAsync: async () => fake.network,
  addNetworkStateListener: (heard: (state: { type: string }) => void) => {
    fake.listeners.add(heard);
    return { remove: () => fake.listeners.delete(heard) };
  },
}));
vi.mock('./auth-client', () => ({
  authClient: {
    $fetch: async (url: string, init?: { method?: string }) => {
      const call = `${init?.method ?? 'GET'} ${url.replace(/^https:\/\/[^/]+/, '')}`;
      fake.calls.push(call);
      const answer = fake.answers.get(call) ?? { status: 200, data: {} };
      return answer.status < 300
        ? { data: answer.data ?? {}, error: null }
        : { data: null, error: { status: answer.status, message: 'refused' } };
    },
  },
}));
vi.mock('@/storage/database', () => import('@/storage/__fixtures__/database'));
vi.mock('expo-file-system', async () => {
  const fs = await import('node:fs');
  const path = await import('node:path');
  const os = await import('node:os');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'video-backup-'));
  class Directory {
    uri: string;
    constructor(...parts: (string | { uri: string })[]) {
      this.uri = path.join(...parts.map((part) => (typeof part === 'string' ? part : part.uri)));
    }
    get exists() {
      return fs.existsSync(this.uri);
    }
    create() {
      fs.mkdirSync(this.uri, { recursive: true });
    }
    list() {
      return fs.readdirSync(this.uri).map((name) => ({ name }));
    }
  }
  class File {
    uri: string;
    constructor(folder: Directory, name: string) {
      this.uri = path.join(folder.uri, name);
    }
    get size() {
      return fs.statSync(this.uri).size;
    }
    info() {
      return { modificationTime: fs.statSync(this.uri).mtimeMs };
    }
    createUploadTask(url: string) {
      return { uploadAsync: () => fake.put(url), cancel: () => (fake.cancelled = true) };
    }
  }
  return { Directory, File, Paths: { document: new Directory(root) } };
});

const ANN = { id: 'ann', name: 'Ann', image: null, anonymous: false };
const PRO = { plan: 'yearly' as const, trial: false, until: null, renews: true, manage: null };
const videos = () => new Directory(Paths.document, 'ann', 'videos').uri;
function film(name: string, daysAgo: number, bytes = 10) {
  mkdirSync(videos(), { recursive: true });
  const file = join(videos(), name);
  writeFileSync(file, new Uint8Array(bytes));
  const at = (Date.now() - daysAgo * 86_400_000) / 1000;
  utimesSync(file, at, at);
}
const synced = new Set<string>();
const inCloud = () =>
  db()
    .select()
    .from(cloudVideos)
    .all()
    .map((row) => takeKey(row.setId, row.take))
    .sort();
const linkFor = (setId: string, take: number, type = 'mp4', size = 10) =>
  fake.answers.set(`POST /videos/${setId}/${take}.${type}/upload?size=${size}`, {
    status: 200,
    data: { url: `https://r2/${setId}-${take}` },
  });

afterAll(() => rmSync(Paths.document.uri, { recursive: true, force: true }));
beforeEach(async () => {
  await migrateDatabase();
  transact((tx) => {
    clearDatabase(tx);
    writeAccount(tx, ANN);
  });
  rmSync(videos(), { recursive: true, force: true });
  fake.network = { type: 'WIFI', isInternetReachable: true };
  fake.put.mockClear();
  fake.calls.length = 0;
  fake.answers.clear();
  synced.clear();
  keepPro(PRO);
  keepVideoBackup({ on: true, mobileData: false });
});

describe('backing up videos', () => {
  it('uploads the oldest synced take first, one a round, until none are left', async () => {
    film('s1-0.mp4', 3, 30);
    film('s2-0.mp4', 9, 20);
    film('s3-0.mp4', 12);
    for (const id of ['s1', 's2']) synced.add(id);
    linkFor('s1', 0, 'mp4', 30);
    linkFor('s2', 0, 'mp4', 20);
    const isSynced = (setId: string) => synced.has(setId);

    expect(await backUpVideo(isSynced)).toBe(true);
    expect(fake.put).toHaveBeenLastCalledWith('https://r2/s2-0');
    expect(fake.calls).toEqual(['POST /videos/s2/0.mp4/upload?size=20', 'PUT /videos/s2/0.mp4']);
    expect(inCloud()).toEqual(['s2:0']);

    expect(await backUpVideo(isSynced)).toBe(false);
    expect(fake.put).toHaveBeenLastCalledWith('https://r2/s1-0');
    expect(inCloud()).toEqual(['s1:0', 's2:0']);

    expect(await backUpVideo(isSynced)).toBe(false);
    expect(fake.put).toHaveBeenCalledTimes(2);
  });

  it('keeps whether a take was filmed as MP4 or MOV, so another phone names it right', async () => {
    film('s1-0.mov', 1);
    synced.add('s1');
    linkFor('s1', 0, 'mov');

    await backUpVideo((setId) => synced.has(setId));
    expect(fake.calls).toEqual(['POST /videos/s1/0.mov/upload?size=10', 'PUT /videos/s1/0.mov']);
    expect(db().select().from(cloudVideos).all()).toEqual([{ setId: 's1', take: 0, type: 'mov' }]);
  });

  it('waits for Wi-Fi unless mobile data is allowed, and does nothing with backup off or without Pro', async () => {
    film('s1-0.mp4', 1);
    synced.add('s1');
    linkFor('s1', 0);
    const isSynced = (setId: string) => synced.has(setId);

    fake.network = { type: 'CELLULAR', isInternetReachable: true };
    await backUpVideo(isSynced);
    keepVideoBackup({ on: false, mobileData: true });
    await backUpVideo(isSynced);
    keepVideoBackup({ on: true, mobileData: true });
    keepPro(null);
    await backUpVideo(isSynced);
    expect(fake.put).not.toHaveBeenCalled();

    keepPro(PRO);
    await backUpVideo(isSynced);
    expect(inCloud()).toEqual(['s1:0']);
  });

  it('stops when the server says the account is not Pro or backup is off, keeping the take for later', async () => {
    film('s1-0.mp4', 1);
    synced.add('s1');
    for (const status of [402, 403]) {
      fake.answers.set('POST /videos/s1/0.mp4/upload?size=10', { status });
      expect(await backUpVideo((setId) => synced.has(setId))).toBe(false);
    }
    expect(fake.put).not.toHaveBeenCalled();
    expect(inCloud()).toEqual([]);
  });

  it('fails the round when the upload fails, and keeps nothing as backed up', async () => {
    film('s1-0.mp4', 1);
    synced.add('s1');
    linkFor('s1', 0);
    fake.put.mockResolvedValueOnce({ status: 500, body: 'R2 down' });

    await expect(backUpVideo((setId) => synced.has(setId))).rejects.toThrow('500');
    expect(fake.calls).toEqual(['POST /videos/s1/0.mp4/upload?size=10']);
    expect(inCloud()).toEqual([]);
  });

  it('deleting the backups turns backup off, so nothing is uploaded again, and empties the cache of streamed copies', async () => {
    film('s1-0.mp4', 1);
    synced.add('s1');
    linkFor('s1', 0);
    const isSynced = (setId: string) => synced.has(setId);
    await backUpVideo(isSynced);
    expect(inCloud()).toEqual(['s1:0']);

    await deleteCloudVideos('ann');
    expect(fake.calls.at(-1)).toBe('DELETE /videos');
    expect(inCloud()).toEqual([]);
    expect(videoCacheStale()).toBe(true);
    await backUpVideo(isSynced);
    expect(fake.put).toHaveBeenCalledTimes(1);
  });

  it('skips a take the server refuses as not synced, and uploads the next one', async () => {
    film('r1-0.mp4', 9);
    film('r2-0.mp4', 1);
    for (const id of ['r1', 'r2']) synced.add(id);
    fake.answers.set('POST /videos/r1/0.mp4/upload?size=10', { status: 409 });
    linkFor('r2', 0);
    const isSynced = (setId: string) => synced.has(setId);

    expect(await backUpVideo(isSynced)).toBe(true);
    await backUpVideo(isSynced);
    expect(inCloud()).toEqual(['r2:0']);
  });

  it('skips a take the server refuses as over its size cap, and uploads the next one', async () => {
    film('b1-0.mp4', 9, 50);
    film('b2-0.mp4', 1);
    for (const id of ['b1', 'b2']) synced.add(id);
    fake.answers.set('POST /videos/b1/0.mp4/upload?size=50', { status: 413 });
    linkFor('b2', 0);
    const isSynced = (setId: string) => synced.has(setId);

    expect(await backUpVideo(isSynced)).toBe(true);
    await backUpVideo(isSynced);
    expect(inCloud()).toEqual(['b2:0']);
  });

  it('never sends an empty take, skips one the server refuses as unreadable, and uploads the next one', async () => {
    film('e1-0.mp4', 9, 0);
    film('e2-0.mp4', 5);
    film('e3-0.mp4', 1);
    for (const id of ['e1', 'e2', 'e3']) synced.add(id);
    fake.answers.set('POST /videos/e2/0.mp4/upload?size=10', { status: 400 });
    linkFor('e3', 0);
    const isSynced = (setId: string) => synced.has(setId);

    expect(await backUpVideo(isSynced)).toBe(true);
    await backUpVideo(isSynced);
    expect(fake.calls.filter((call) => call.includes('/e1/'))).toEqual([]);
    expect(inCloud()).toEqual(['e3:0']);
  });

  it('skips a take whose upload the server cannot find at confirm, and uploads the next one', async () => {
    film('q1-0.mp4', 9);
    film('q2-0.mp4', 1);
    for (const id of ['q1', 'q2']) synced.add(id);
    linkFor('q1', 0);
    linkFor('q2', 0);
    fake.answers.set('PUT /videos/q1/0.mp4', { status: 409 });
    const isSynced = (setId: string) => synced.has(setId);

    expect(await backUpVideo(isSynced)).toBe(true);
    await backUpVideo(isSynced);
    expect(inCloud()).toEqual(['q2:0']);
  });

  it('stops an upload when the phone leaves Wi-Fi for mobile data, and confirms nothing', async () => {
    film('s1-0.mp4', 1);
    synced.add('s1');
    linkFor('s1', 0);
    fake.cancelled = false;
    fake.put.mockImplementationOnce(async () => {
      for (const heard of fake.listeners) heard({ type: 'CELLULAR' });
      if (fake.cancelled) throw new Error('cancelled');
      return { status: 200, body: '' };
    });

    await expect(backUpVideo((setId) => synced.has(setId))).rejects.toThrow('cancelled');
    expect(fake.calls).toEqual(['POST /videos/s1/0.mp4/upload?size=10']);
    expect(fake.listeners.size).toBe(0);
  });

  it('finishes an upload on mobile data when mobile data is turned off during it', async () => {
    film('s1-0.mp4', 1);
    synced.add('s1');
    linkFor('s1', 0);
    keepVideoBackup({ on: true, mobileData: true });
    fake.network = { type: 'CELLULAR', isInternetReachable: true };
    fake.cancelled = false;
    fake.put.mockImplementationOnce(async () => {
      keepVideoBackup({ on: true, mobileData: false });
      for (const heard of fake.listeners) heard({ type: 'CELLULAR' });
      if (fake.cancelled) throw new Error('cancelled');
      return { status: 200, body: '' };
    });

    await backUpVideo((setId) => synced.has(setId));
    expect(inCloud()).toEqual(['s1:0']);
  });

  it('waits on any connection but Wi-Fi when mobile data is off, a VPN over mobile data too', async () => {
    film('s1-0.mp4', 1);
    synced.add('s1');
    linkFor('s1', 0);
    fake.network = { type: 'VPN', isInternetReachable: true };
    await backUpVideo((setId) => synced.has(setId));
    expect(fake.put).not.toHaveBeenCalled();
  });

  it('a take still uploading when the backups are deleted is not kept as backed up', async () => {
    film('s1-0.mp4', 1);
    synced.add('s1');
    linkFor('s1', 0);
    fake.put.mockImplementationOnce(async () => {
      await deleteCloudVideos('ann');
      fake.answers.set('PUT /videos/s1/0.mp4', { status: 403 });
      return { status: 200, body: '' };
    });

    expect(await backUpVideo((setId) => synced.has(setId))).toBe(false);
    expect(fake.calls).toEqual([
      'POST /videos/s1/0.mp4/upload?size=10',
      'DELETE /videos',
      'PUT /videos/s1/0.mp4',
    ]);
    expect(inCloud()).toEqual([]);
  });

  it('keeps nothing when the server refuses the confirm, and carries on', async () => {
    film('s1-0.mp4', 1);
    synced.add('s1');
    linkFor('s1', 0);
    fake.answers.set('PUT /videos/s1/0.mp4', { status: 403 });

    expect(await backUpVideo((setId) => synced.has(setId))).toBe(false);
    expect(inCloud()).toEqual([]);
  });

  it('keeps a take past 30 days while it can still upload, and a backed-up one until a pull or while signed out', () => {
    film('s1-0.mp4', 40);
    film('s2-0.mp4', 40);
    film('s3-0.mp4', 40, 0);
    const keeps = (setId: string, { pulled = true, refused = false } = {}) =>
      keepsOldVideo(pulled)(setId, 0, new File(new Directory(videos()), `${setId}-0.mp4`), refused);
    expect([keeps('s1'), keeps('s3'), keeps('s1', { refused: true })]).toEqual([
      true,
      false,
      false,
    ]);
    keepCloudVideo({ setId: 's1', take: 0, type: 'mp4' });
    expect([keeps('s1'), keeps('s1', { pulled: false })]).toEqual([false, true]);
    transact((tx) => writeAccount(tx, { ...ANN, signedOut: true }));
    expect([keeps('s1'), keeps('s2'), keeps('s3')]).toEqual([true, true, false]);
    keepPro(null);
    expect([keeps('s1'), keeps('s2')]).toEqual([true, false]);
  });

  it('trusts the cloud list to free space only while signed in with Pro, when sync keeps it current', () => {
    keepCloudVideo({ setId: 's1', take: 0, type: 'mp4' });
    expect(backedUp()('s1', 0)).toBe(true);
    keepPro(null);
    expect(backedUp()('s1', 0)).toBe(false);
  });
});

describe('deleting the backups', () => {
  it('deletes for the account shown when the dialog opened, not one that signed in under it', async () => {
    const dialog = createActor(backups).start();
    dialog.send({ type: 'ask' });
    transact((tx) => writeAccount(tx, { ...ANN, id: 'bob', name: 'Bob' }));
    dialog.send({ type: 'delete' });
    await vi.waitFor(() => expect(dialog.getSnapshot().value).toBe('idle'));
    expect(fake.calls).toEqual([]);
  });

  it('sends nothing when another account signed in before its turn came', async () => {
    let signIn = () => {};
    const signedIn = new Promise<void>((resolve) => (signIn = resolve));
    const held = syncTurn(async () => {
      await signedIn;
      transact((tx) => writeAccount(tx, { ...ANN, id: 'bob', name: 'Bob' }));
    });
    const deleting = deleteCloudVideos('ann');
    signIn();
    await Promise.all([held, deleting]);
    expect(fake.calls).toEqual([]);
    expect(videoBackup().on).toBe(true);
  });

  it('a delete that fails, offline or refused, leaves backup on and the list as it was', async () => {
    keepCloudVideo({ setId: 's1', take: 0, type: 'mp4' });
    fake.answers.set('DELETE /videos', { status: 500 });
    await expect(deleteCloudVideos('ann')).rejects.toThrow();
    expect(videoBackup().on).toBe(true);
    expect(inCloud()).toEqual(['s1:0']);
  });
});

describe('a phone without Pro hearing about its backups', () => {
  const DAY = 86_400_000;
  beforeEach(() => {
    keepPro(null);
    keepCloudVideo({ setId: 's1', take: 0, type: 'mp4' });
  });

  it('forgets the list and its streamed copies once the server holds none, deleted from another phone or after the 30 days', async () => {
    keepVideosDeleteOn(Date.now() + 9 * DAY);
    fake.answers.set('GET /me', { status: 200, data: { videosDeleteOn: null, cloudVideos: 0 } });
    await hearVideosDeleteOn();
    expect(inCloud()).toEqual([]);
    expect(videosDeleteOn()).toBeNull();
    expect(videoCacheStale()).toBe(true);
  });

  it("keeps the list and the server's date while the server still holds the videos, even past an old date", async () => {
    keepVideosDeleteOn(Date.now() - DAY);
    fake.answers.set('GET /me', { status: 200, data: { videosDeleteOn: null, cloudVideos: 1 } });
    await hearVideosDeleteOn();
    expect(inCloud()).toEqual(['s1:0']);
    expect(videosDeleteOn()).toBeNull();
    expect(videoCacheStale()).toBe(false);

    const on = Date.now() + 20 * DAY;
    fake.answers.set('GET /me', { status: 200, data: { videosDeleteOn: on, cloudVideos: 1 } });
    await hearVideosDeleteOn();
    expect(videosDeleteOn()).toBe(on);
  });

  it('counts the videos that have no copy in the cloud, the ones Remove from this phone loses', () => {
    film('s1-0.mp4', 1);
    film('s1-1.mp4', 1);
    film('s2-0.mp4', 1);
    expect(phoneOnlyVideos()).toBe(2);
    keepCloudVideo({ setId: 's2', take: 0, type: 'mp4' });
    expect(phoneOnlyVideos()).toBe(1);
  });
});
