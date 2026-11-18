import { Directory, File, Paths } from 'expo-file-system';
import { readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import { createActor, waitFor } from 'xstate';

import { asksAfterSave, consent, setSharing, sharingNow } from './consent';
import { SessionGone } from './server';
import { shareTraces } from './share-traces';
import { withdrawalQueued } from './store';
import { syncTurn } from './sync';
import { db, migrateDatabase } from '@/storage/__fixtures__/database';
import { account, inAccountFolder, writeAccount } from '@/storage/account';
import { db as database } from '@/storage/database';
import { clearDatabase } from '@/storage/clear';
import { settleUnasked } from '@/storage/set-files';
import { POLICY_VERSION, sharing, writeSharing } from '@/storage/consent';
import * as schema from '@/storage/schema';

// Our server is faked; the files are real, in a folder of their own, and so is SQLite.
const fake = vi.hoisted(() => ({
  upload: vi.fn<(url: string) => Promise<{ status: number; body: string }>>(),
  cookie: vi.fn(async () => 'session=1'),
  /** Our server's JSON calls: `/me` holds no consent (only asked after a 403), and `/consent` takes it. */
  fetch: vi.fn(async (_url: string, _init?: { body?: { granted?: boolean } }) => ({
    data: { consents: [] },
    error: null,
  })),
  /** Called for each file moved; throw to fail that move. */
  move: vi.fn(),
  /** `local` becomes the anonymous user `anon`, its files with it (identity's adopt). */
  anonymous: vi.fn(async () => {}),
}));
vi.mock('expo-constants', () => ({ default: {} }));
vi.mock('./auth-client', () => ({ authClient: { getCookie: fake.cookie, $fetch: fake.fetch } }));
vi.mock('./anonymous', () => ({ becomeAnonymous: fake.anonymous }));
vi.mock('expo-network', () => ({
  getNetworkStateAsync: async () => ({ isInternetReachable: true }),
}));
vi.mock('@/storage/database', () => import('@/storage/__fixtures__/database'));
vi.mock('expo-file-system', async () => {
  const fs = await import('node:fs');
  const path = await import('node:path');
  const os = await import('node:os');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'share-traces-'));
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
    constructor(
      folder: Directory,
      private name: string,
    ) {
      this.uri = path.join(folder.uri, name);
    }
    move(to: Directory) {
      fake.move(this.name);
      fs.renameSync(this.uri, path.join(to.uri, this.name));
    }
    upload(url: string) {
      return fake.upload(url);
    }
  }
  return { Directory, File, Paths: { document: new Directory(root) } };
});

const folder = (name: string, owner = account()?.id ?? '') =>
  new Directory(Paths.document, owner, 'traces', name);
const files = (name: string) => (folder(name).exists ? readdirSync(folder(name).uri).sort() : []);
function record(name: string, ...setIds: string[]) {
  folder(name).create();
  for (const setId of setIds) writeFileSync(new File(folder(name), `${setId}.sht`).uri, 'trace');
}
/** The sets whose workout the server has (the workout feature decides; faked here). */
const onServer = new Set<string>();
const synced = (setId: string) => onServer.has(setId);
const share = (traces: boolean) =>
  database().transaction((tx) => writeSharing(tx, { traces, policyVersion: POLICY_VERSION }));
const uploaded = () =>
  fake.upload.mock.calls
    .map(([url]) => url.split('/').at(-1) ?? '')
    .sort((a, b) => a.localeCompare(b));

// The mock's temporary folder.
afterAll(() => rmSync(Paths.document.uri, { recursive: true, force: true }));
beforeEach(async () => {
  await migrateDatabase();
  database().transaction((tx) => clearDatabase(tx));
  await migrateDatabase();
  fake.upload.mockReset();
  fake.move.mockReset();
  fake.fetch.mockReset().mockImplementation(async () => ({ data: { consents: [] }, error: null }));
  onServer.clear();
  for (const owner of ['local', 'anon'])
    rmSync(new Directory(Paths.document, owner).uri, { recursive: true, force: true });
});

/** The sheet as it opens: online, asking. */
async function asked() {
  const actor = createActor(consent).start();
  await waitFor(actor, (s) => s.matches('asking'));
  return actor;
}

describe('sharing traces', () => {
  it("shares each synced set's trace once, only while sharing is on; one the server can't read moves aside", async () => {
    for (const setId of ['s1', 's2', 's5']) onServer.add(setId);
    record('pending', 's1', 's2', 's3');
    record('private', 's4');
    fake.upload.mockImplementation(async (url) =>
      url.endsWith('/s2') ? { status: 422, body: 'not a trace' } : { status: 204, body: '' },
    );
    vi.spyOn(console, 'warn').mockImplementation(() => {});

    await shareTraces(synced);
    expect(uploaded()).toEqual([]);

    share(true);
    await shareTraces(synced);
    expect(uploaded()).toEqual(['s1', 's2']);
    expect(files('sent')).toEqual(['s1.sht']);
    expect(files('unread')).toEqual(['s2.sht']);
    // Its workout hasn't reached the server: it waits.
    expect(files('pending')).toEqual(['s3.sht']);
    expect(files('private')).toEqual(['s4.sht']);

    await shareTraces(synced);
    expect(uploaded()).toHaveLength(2);
    onServer.add('s3');
    await shareTraces(synced);
    expect(uploaded()).toEqual(['s1', 's2', 's3']);
    expect(files('sent')).toEqual(['s1.sht', 's3.sht']);

    // Turned off: nothing more goes.
    record('pending', 's5');
    share(false);
    await shareTraces(synced);
    expect(uploaded()).toHaveLength(3);
  });

  it('a sign-in waits for the file going up, not the whole backlog', async () => {
    for (const setId of ['s1', 's2']) onServer.add(setId);
    record('pending', 's1', 's2');
    share(true);
    let finish = () => {};
    fake.upload
      .mockImplementationOnce(
        () => new Promise((resolve) => (finish = () => resolve({ status: 204, body: '' }))),
      )
      .mockResolvedValue({ status: 204, body: '' });
    const sharing = shareTraces(synced);
    await vi.waitFor(() => expect(fake.upload).toHaveBeenCalledTimes(1));
    let signedIn = false;
    const signingIn = syncTurn(async () => {
      // The first file is up; the second waits for the sign-in.
      expect(uploaded()).toHaveLength(1);
      signedIn = true;
    });
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(signedIn).toBe(false);
    finish();
    await Promise.all([sharing, signingIn]);
    expect(signedIn).toBe(true);
    expect(files('sent')).toEqual(['s1.sht', 's2.sht']);
  });

  it("signed out while a file goes up, the rest wait: the cookie by then may be another account's", async () => {
    for (const setId of ['s1', 's2']) onServer.add(setId);
    record('pending', 's1', 's2');
    share(true);
    fake.upload
      .mockImplementationOnce(async () => {
        const kept = account();
        if (!kept) throw new Error('no account');
        database().transaction((tx) => writeAccount(tx, { ...kept, signedOut: true }));
        return { status: 204, body: '' };
      })
      .mockResolvedValue({ status: 204, body: '' });
    await shareTraces(synced);
    expect(uploaded()).toEqual(['s1']);
    expect(files('pending')).toEqual(['s2.sht']);
  });

  it('sends nothing once sharing is turned off, even while it reads the session', async () => {
    share(true);
    onServer.add('s1').add('s2');
    record('pending', 's1');
    fake.cookie.mockImplementationOnce(async () => {
      share(false);
      return 'session=1';
    });
    await shareTraces(synced);
    expect(uploaded()).toEqual([]);
  });

  it('stops sharing here too when the server says it was turned off on another phone', async () => {
    share(true);
    onServer.add('s1').add('s2');
    record('pending', 's1', 's2');
    fake.upload.mockResolvedValue({ status: 403, body: 'sharing is off' });
    await shareTraces(synced);
    expect(uploaded()).toHaveLength(1);
    expect(sharingNow()).toBe(false);
    expect(db().select().from(schema.outbox).all()).toEqual([]);
    expect(files('pending')).toEqual(['s1.sht', 's2.sht']);
  });

  it('an upload cut off goes again next time', async () => {
    share(true);
    onServer.add('s1').add('s2');
    record('pending', 's1');
    fake.upload.mockRejectedValueOnce(new Error('Connection reset'));
    await expect(shareTraces(synced)).rejects.toThrow('Connection reset');
    expect(files('pending')).toEqual(['s1.sht']);

    fake.upload.mockResolvedValue({ status: 204, body: '' });
    await shareTraces(synced);
    expect(files('pending')).toEqual([]);
    expect(files('sent')).toEqual(['s1.sht']);
  });

  it('a session the server ended stops it, and the next launch asks to sign in', async () => {
    share(true);
    onServer.add('s1');
    record('pending', 's1');
    fake.upload.mockResolvedValue({ status: 401, body: '' });
    await expect(shareTraces(synced)).rejects.toThrow(SessionGone);
    expect(account()).toMatchObject({ id: 'local', signedOut: true });
    expect(files('pending')).toEqual(['s1.sht']);
  });
});

describe('the traces recorded before the question', () => {
  beforeEach(() => {
    fake.anonymous.mockImplementation(async () => {
      if (account()?.id !== 'local') return;
      renameSync(
        new Directory(Paths.document, 'local').uri,
        new Directory(Paths.document, 'anon').uri,
      );
      database().transaction((tx) =>
        writeAccount(tx, { id: 'anon', name: '', image: null, anonymous: true }),
      );
    });
    record('unasked', 'u1', 'u2');
    record('private', 'p1');
  });

  it("Share from this phone's own account makes it anonymous, and once the server has the yes the backlog is shared; private stays", async () => {
    const atTheServer: { who?: string; unasked: string[] }[] = [];
    fake.fetch.mockImplementation(async (url) => {
      if (url.endsWith('/consent'))
        atTheServer.push({ who: account()?.id, unasked: files('unasked') });
      return { data: { consents: [] }, error: null };
    });
    await setSharing(true);
    expect(atTheServer).toEqual([{ who: 'anon', unasked: ['u1.sht', 'u2.sht'] }]);
    expect(files('pending')).toEqual(['u1.sht', 'u2.sht']);
    expect(files('unasked')).toEqual([]);
    expect(files('private')).toEqual(['p1.sht']);
  });

  it('a Share the server never got leaves them unasked', async () => {
    fake.fetch.mockRejectedValue(new Error('fetch failed: Unable to resolve host'));
    await expect(setSharing(true)).rejects.toThrow('Unable to resolve host');
    expect(sharingNow()).toBe(false);
    expect(files('unasked')).toEqual(['u1.sht', 'u2.sht']);
    expect(files('pending')).toEqual([]);
  });

  it('Not now keeps them on this phone for good, and tells nobody', async () => {
    const actor = await asked();
    actor.send({ type: 'notNow' });
    await waitFor(actor, (s) => s.status === 'done');
    expect(files('private')).toEqual(['p1.sht', 'u1.sht', 'u2.sht']);
    expect(files('unasked')).toEqual([]);
    expect(fake.fetch).not.toHaveBeenCalled();
    expect(fake.anonymous).not.toHaveBeenCalled();

    // A later yes, from Profile: only what is recorded from then on is shared.
    await setSharing(true);
    expect(files('pending')).toEqual([]);
    expect(files('private')).toEqual(['p1.sht', 'u1.sht', 'u2.sht']);
  });

  it.each(['notNow', 'dismiss'] as const)(
    'a %s whose move fails still keeps the no, so a later yes never shares what was declined',
    async (type) => {
      vi.spyOn(console, 'warn').mockImplementation(() => {});
      fake.move
        .mockImplementationOnce(() => {})
        .mockImplementationOnce(() => {
          throw new Error('disk full');
        });
      const actor = await asked();
      actor.send({ type });
      await waitFor(actor, (s) => s.status === 'done');
      // A swipe closes the sheet at once; the moves go on behind it.
      await vi.waitFor(() => expect(fake.move).toHaveBeenCalledTimes(2));
      expect(sharing()).toEqual({ traces: false, policyVersion: POLICY_VERSION });
      expect(files('unasked')).toEqual(['u2.sht']);

      // A yes from Profile before the next launch finishes the no's moves first.
      await setSharing(true);
      expect(files('private')).toEqual(['p1.sht', 'u1.sht', 'u2.sht']);
      expect(files('pending')).toEqual([]);
    },
  );

  it('the sheet asks after a saved workout while a trace waits for an answer under this policy, never signed out', () => {
    expect(asksAfterSave()).toBe(true);
    const kept = account();
    if (!kept) throw new Error('no account');
    database().transaction((tx) => writeAccount(tx, { ...kept, signedOut: true }));
    expect(asksAfterSave()).toBe(false);
    database().transaction((tx) => writeAccount(tx, kept));
    database().transaction((tx) => writeSharing(tx, { traces: true, policyVersion: '2020-01-01' }));
    expect(asksAfterSave()).toBe(true);
    share(false);
    expect(asksAfterSave()).toBe(false);
  });

  it('a Not now on the next sheet wins over a Share still on its way: the server withdraws it, nothing is shared', async () => {
    let answer = () => {};
    fake.fetch.mockImplementationOnce(
      () =>
        new Promise((resolve) => (answer = () => resolve({ data: { consents: [] }, error: null }))),
    );
    const first = await asked();
    first.send({ type: 'agree' });
    first.send({ type: 'dismiss' });
    await vi.waitFor(() => expect(fake.fetch).toHaveBeenCalled());
    // Another workout, another sheet: Not now while the first Share hasn't been answered.
    const next = await asked();
    next.send({ type: 'notNow' });
    answer();
    await waitFor(next, (s) => s.status === 'done');
    expect(sharing()).toEqual({ traces: false, policyVersion: POLICY_VERSION });
    expect(fake.fetch.mock.calls.map(([, init]) => init?.body?.granted)).toEqual([true, false]);
    expect(files('private')).toEqual(['p1.sht', 'u1.sht', 'u2.sht']);
    expect(files('pending')).toEqual([]);
  });

  it('two Shares on their way at once share the traces recorded before the question', async () => {
    let answer = () => {};
    fake.fetch.mockImplementationOnce(
      () =>
        new Promise((resolve) => (answer = () => resolve({ data: { consents: [] }, error: null }))),
    );
    // The sheet's Share, still on its way, then Profile's switch turned on.
    const first = setSharing(true);
    await vi.waitFor(() => expect(fake.fetch).toHaveBeenCalled());
    const second = setSharing(true);
    answer();
    await Promise.all([first, second]);
    expect(sharingNow()).toBe(true);
    expect(withdrawalQueued()).toBe(false);
    expect(files('pending')).toEqual(['u1.sht', 'u2.sht']);
    expect(files('private')).toEqual(['p1.sht']);
  });

  it('Not now waits for a trace still being written, so it lands private too, out of a later yes', async () => {
    let land = () => {};
    const writing = inAccountFolder(
      () =>
        new Promise<void>((resolve) => {
          land = () => {
            record('unasked', 'u3');
            resolve();
          };
        }),
    );
    const actor = await asked();
    actor.send({ type: 'notNow' });
    await new Promise((resolve) => setTimeout(resolve, 10));
    land();
    await writing;
    await waitFor(actor, (s) => s.status === 'done');
    await setSharing(true);
    expect(files('private')).toEqual(['p1.sht', 'u1.sht', 'u2.sht', 'u3.sht']);
    expect(files('pending')).toEqual([]);
  });

  it('turning sharing off stops uploads at once, though a Share ahead of it waits for a trace being written', async () => {
    let land = () => {};
    const writing = inAccountFolder(() => new Promise<void>((resolve) => (land = resolve)));
    // The yes is kept, then waits for the folder to move the backlog.
    const sharingOn = setSharing(true);
    await vi.waitFor(() => expect(sharingNow()).toBe(true));
    const sharingOff = setSharing(false);
    expect(sharingNow()).toBe(false);
    // Killed now, the next launch still tells the server.
    expect(withdrawalQueued()).toBe(true);
    land();
    await Promise.all([writing, sharingOn, sharingOff]);
    expect(sharing()).toEqual({ traces: false, policyVersion: POLICY_VERSION });
    expect(fake.fetch.mock.calls.map(([, init]) => init?.body?.granted)).toEqual([true, false]);
    expect(files('private')).toEqual(['p1.sht', 'u1.sht', 'u2.sht']);
    expect(files('pending')).toEqual([]);
  });

  it('launch finishes the moves for the answer in force, and leaves them while there is none', async () => {
    await settleUnasked(null);
    expect(files('unasked')).toEqual(['u1.sht', 'u2.sht']);
    await settleUnasked(false);
    expect(files('private')).toEqual(['p1.sht', 'u1.sht', 'u2.sht']);
    expect(files('unasked')).toEqual([]);
  });
});
