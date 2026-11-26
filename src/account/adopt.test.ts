import { beforeEach, describe, expect, it, vi } from 'vite-plus/test';

import { createActor } from 'xstate';

import { adopt, finishAdopting } from './adopt';
import { accountSnapshot, cookieCrossed, crossCookie, keepSignIn, sessionNow } from './store';
import { account, inAccountFolder, LOCAL, writeAccount } from '@/storage/account';
import { clearDatabase } from '@/storage/clear';
import { db, migrateDatabase } from '@/storage/__fixtures__/database';
import { db as database } from '@/storage/database';
import { challenges, settings, syncCursors } from '@/storage/schema';

vi.mock('@/storage/database', () => import('@/storage/__fixtures__/database'));
const disk = vi.hoisted(() => ({ files: new Set<string>(), failMoves: 0 }));
vi.mock('expo-file-system', () => {
  const join = (parts: (string | { path: string })[]) =>
    parts.map((part) => (typeof part === 'string' ? part : part.path)).join('/');
  const under = (path: string) => [...disk.files].filter((file) => file.startsWith(`${path}/`));
  class File {
    path: string;
    constructor(...parts: (string | { path: string })[]) {
      this.path = join(parts);
    }
    get name() {
      return this.path.split('/').at(-1) ?? '';
    }
    async move(to: { path: string }) {
      if (disk.failMoves-- > 0) throw new Error('killed');
      disk.files.delete(this.path);
      disk.files.add(`${to.path}/${this.name}`);
    }
  }
  class Directory extends File {
    get exists() {
      return under(this.path).length > 0;
    }
    rename(name: string) {
      const to = [...this.path.split('/').slice(0, -1), name].join('/');
      for (const file of under(this.path)) {
        disk.files.delete(file);
        disk.files.add(to + file.slice(this.path.length));
      }
    }
    list() {
      const names = new Set(under(this.path).map((file) => file.slice(this.path.length + 1)));
      const children = new Map<string, File>();
      for (const name of names) {
        const [first, ...rest] = name.split('/');
        children.set(first, rest.length ? new Directory(this, first) : new File(this, first));
      }
      return [...children.values()];
    }
    delete() {
      for (const file of under(this.path)) disk.files.delete(file);
    }
    create() {}
  }
  return { Paths: { document: 'documents' }, Directory, File };
});

const anon = { id: 'anon', name: '', image: null, anonymous: true };
const ann = { id: 'ann', name: 'Ann Lee', image: null };
const files = () => [...disk.files].sort();

describe('the phone taking on a new account', () => {
  beforeEach(async () => {
    await migrateDatabase();
    database().transaction((tx) => {
      clearDatabase(tx);
      writeAccount(tx, LOCAL);
    });
    db()
      .insert(challenges)
      .values({ id: 'c', owner: 'local', visibility: 'private', currentVersionId: 'v' })
      .run();
    disk.files = new Set([
      'documents/local/traces/pending/s1.sht',
      'documents/local/videos/s1-1.mp4',
    ]);
    disk.failMoves = 0;
  });

  it('moves the files from local to an anonymous user, then into a Google account with files here already', async () => {
    await adopt('local', anon);
    expect(account()).toMatchObject(anon);
    expect(files()).toEqual([
      'documents/anon/traces/pending/s1.sht',
      'documents/anon/videos/s1-1.mp4',
    ]);

    disk.files.add('documents/ann/videos/s0-1.mp4');
    db().insert(syncCursors).values({ stream: 'changes', cursor: '42' }).run();
    await adopt('anon', ann);
    expect(account()).toMatchObject(ann);
    expect(files()).toEqual([
      'documents/ann/traces/pending/s1.sht',
      'documents/ann/videos/s0-1.mp4',
      'documents/ann/videos/s1-1.mp4',
    ]);
    expect(db().select().from(syncCursors).all()).toEqual([]);
  });

  it('a screen that opens for the account just signed in sees its session open, so its first call is not taken for a sign-out', async () => {
    const actor = createActor(accountSnapshot).start();
    const opened: { crossed: boolean; session: string }[] = [];
    actor.subscribe(({ context }) => {
      if (context.value?.account?.id !== 'ann' || opened.length > 0) return;
      queueMicrotask(() => opened.push({ crossed: cookieCrossed(), session: sessionNow() }));
    });
    crossCookie();
    await keepSignIn(ann);
    actor.stop();
    expect(opened).toEqual([{ crossed: false, session: sessionNow() }]);
  });

  it('finishes at the next launch when the app was killed moving the files', async () => {
    disk.files.add('documents/ann/videos/s0-1.mp4');
    disk.failMoves = 1;
    await expect(adopt('local', ann)).rejects.toThrow('killed');
    expect(account()?.id).toBe('local');

    await finishAdopting();
    expect(account()).toMatchObject(ann);
    expect(files()).toEqual([
      'documents/ann/traces/pending/s1.sht',
      'documents/ann/videos/s0-1.mp4',
      'documents/ann/videos/s1-1.mp4',
    ]);
    expect(db().select().from(settings).all()).toHaveLength(1);
  });

  it('finishes at the next launch when the app was killed after the files moved', async () => {
    const transaction = db().transaction.bind(db());
    vi.spyOn(db(), 'transaction')
      .mockImplementationOnce(transaction)
      .mockImplementationOnce(() => {
        throw new Error('killed');
      });
    await expect(adopt('local', anon)).rejects.toThrow('killed');
    vi.restoreAllMocks();
    expect(account()?.id).toBe('local');
    expect(files()).toEqual([
      'documents/anon/traces/pending/s1.sht',
      'documents/anon/videos/s1-1.mp4',
    ]);

    await finishAdopting();
    expect(account()).toMatchObject(anon);
  });

  it('waits for a trace still being written, so it lands in the folder that moves', async () => {
    let land = () => {};
    const writing = inAccountFolder(async () => {
      const path = `documents/${account()?.id}/traces/pending/s2.sht`;
      await new Promise<void>((resolve) => (land = resolve));
      disk.files.add(path);
    });
    const adopting = adopt('local', anon);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(account()?.id).toBe('local');
    land();
    await Promise.all([writing, adopting]);
    expect(account()).toMatchObject(anon);
    expect(files()).toEqual([
      'documents/anon/traces/pending/s1.sht',
      'documents/anon/traces/pending/s2.sht',
      'documents/anon/videos/s1-1.mp4',
    ]);
  });

  it("a write that starts while the folder is moving waits, and lands in the new account's folder", async () => {
    let land = () => {};
    const landed = new Promise<void>((resolve) => (land = resolve));
    const write = (setId: string, wait: boolean) =>
      inAccountFolder(async () => {
        const path = `documents/${account()?.id}/traces/pending/${setId}.sht`;
        if (wait) await landed;
        disk.files.add(path);
      });
    const first = write('s2', true);
    const adopting = adopt('local', anon);
    const second = write('s3', false);
    land();
    await Promise.all([first, adopting, second]);
    expect(files()).toEqual([
      'documents/anon/traces/pending/s1.sht',
      'documents/anon/traces/pending/s2.sht',
      'documents/anon/traces/pending/s3.sht',
      'documents/anon/videos/s1-1.mp4',
    ]);
  });
});
