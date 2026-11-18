import { beforeEach, describe, expect, it, vi } from 'vite-plus/test';

import { createActor } from 'xstate';

import {
  accountSnapshot,
  forgetAccount,
  keepAccount,
  keepGrant,
  keepPro,
  keepSharing,
  keepSignIn,
  keepWithdrawal,
  markSignedOut,
} from './store';
import { account, inAccountFolder, LOCAL, userId } from '@/storage/account';
import { db, migrateDatabase } from '@/storage/__fixtures__/database';
import { subscribeVideos } from '@/storage/set-files';
import { clearDatabase } from '@/storage/clear';
import { db as database } from '@/storage/database';
import * as schema from '@/storage/schema';

vi.mock('@/storage/database', () => import('@/storage/__fixtures__/database'));
// The account folders on the phone: their paths, and which were deleted.
const folders = vi.hoisted((): { deleted: string[] } => ({ deleted: [] }));
vi.mock('expo-file-system', () => ({
  Paths: { document: 'documents' },
  Directory: class {
    path: string;
    exists = true;
    constructor(...parts: string[]) {
      this.path = parts.join('/');
    }
    delete() {
      folders.deleted.push(this.path);
    }
  },
}));

const ann = { id: 'ann', name: 'Ann Lee', image: 'https://photo/ann' };

/** A row in every table, parents before children: a challenge, its version, a run, a workout and its set. */
function train() {
  const d = db();
  d.insert(schema.challenges)
    .values({ id: 'c', owner: 'ann', visibility: 'private', currentVersionId: 'v' })
    .run();
  d.insert(schema.challengeVersions)
    .values({
      id: 'v',
      challengeId: 'c',
      number: 1,
      name: 'Push-ups',
      days: 30,
      dailyTotal: false,
      restartOnMiss: false,
      plan: {},
      createdAt: 1,
    })
    .run();
  d.insert(schema.runs)
    .values({ id: 'r', challengeId: 'c', pinnedVersionId: 'v', startedOn: '2026-11-01' })
    .run();
  d.insert(schema.workouts)
    .values({
      id: 'w',
      runId: 'r',
      versionId: 'v',
      day: '2026-11-01',
      status: 'done',
      startedAt: 1,
      tzOffsetMin: 0,
      tz: 'UTC',
      appVersion: '1.0.0',
    })
    .run();
  d.insert(schema.sets)
    .values({
      id: 's',
      workoutId: 'w',
      planStep: 0,
      exercise: 'pushup',
      goal: {},
      reps: 10,
      noReps: 0,
      heldMs: 0,
      startedAt: 1,
      endedAt: 2,
      counterVersion: '1.0.0',
      attempts: [],
    })
    .run();
  d.insert(schema.streakEvents)
    .values({ id: 'earned:2026-11-01', day: '2026-11-01', kind: 'earned', createdAt: 1 })
    .run();
  d.insert(schema.outbox)
    .values({ entity: 'workout', entityId: 'w', op: 'upsert', payload: {}, createdAt: 1 })
    .run();
}

const rowsLeft = () =>
  Object.values(schema)
    .filter((table) => table !== schema.settings)
    .map((table) => db().select().from(table).all().length);

// Each test starts from an empty database, whatever order they run in.
beforeEach(async () => {
  await migrateDatabase();
  database().transaction((tx) => clearDatabase(tx));
  folders.deleted.length = 0;
});

describe('keeping the account that signed in', () => {
  beforeEach(() => keepAccount(ann));

  it('keeps the data and what is unsent when the server ends the session, until the same account signs in again', async () => {
    train();
    markSignedOut();
    expect(account()).toMatchObject({ id: 'ann', signedOut: true });
    expect(userId()).toBe('ann');

    await keepSignIn(ann);
    expect(account()?.signedOut).toBe(false);
    expect(db().select().from(schema.sets).all()).toHaveLength(1);
    expect(db().select().from(schema.outbox).all()).toHaveLength(1);
  });
});

describe('deleting the account', () => {
  it('clears the phone back to the placeholder: every table and its folder', async () => {
    keepAccount(ann);
    train();
    let videosRemoved = false;
    const unsubscribe = subscribeVideos(() => {
      videosRemoved = folders.deleted.includes('documents/ann');
    });
    try {
      await forgetAccount();
    } finally {
      unsubscribe();
    }
    expect(videosRemoved).toBe(true);
    expect(rowsLeft().every((n) => n === 0)).toBe(true);
    expect(account()).toMatchObject(LOCAL);
    expect(folders.deleted).toEqual(['documents/ann']);
  });

  it('waits for the traces being written, so none lands after the folder went or under the placeholder', async () => {
    keepAccount(ann);
    const landed: string[] = [];
    let land = () => {};
    const landing = new Promise<void>((resolve) => (land = resolve));
    // One trace being written, another waiting behind it; each lands in the account of its turn.
    const writes = [
      inAccountFolder(async () => {
        await landing;
        landed.push(`documents/${userId()}/s1`);
      }),
      inAccountFolder(async () => {
        landed.push(`documents/${userId()}/s2`);
      }),
    ];
    const forgetting = forgetAccount();
    land();
    await Promise.all([...writes, forgetting]);
    expect(landed).toEqual(['documents/ann/s1', 'documents/ann/s2']);
    expect(folders.deleted).toEqual(['documents/ann']);
    expect(account()).toMatchObject(LOCAL);
  });
});

it('shows the screens each change to the account, the sharing answer and paid by the time its write returns', async () => {
  keepAccount(LOCAL);
  const actor = createActor(accountSnapshot).start();
  const kept = () => actor.getSnapshot().context.value;
  expect(kept()).toMatchObject({ account: { id: 'local' }, sharing: null });

  keepSharing({ traces: true, policyVersion: 'p1' });
  expect(kept()?.sharing).toEqual({ traces: true, policyVersion: 'p1' });
  keepWithdrawal('p1');
  expect(kept()?.sharing?.traces).toBe(false);
  keepGrant('p2');
  expect(kept()?.sharing).toEqual({ traces: true, policyVersion: 'p2' });

  // A purchase: what it unlocks shows as it returns.
  expect(kept()?.paid).toBe(false);
  keepPro({
    plan: 'yearly',
    trial: false,
    until: '2027-11-17T00:00:00Z',
    renews: true,
    manage: null,
  });
  expect(kept()).toMatchObject({ paid: true, pro: { plan: 'yearly', renews: true } });

  keepAccount(ann);
  expect(kept()?.account).toMatchObject(ann);
  markSignedOut();
  expect(kept()?.account?.signedOut).toBe(true);
  // Signed in again as the same account (`adopt`).
  await keepSignIn(ann);
  expect(kept()?.account?.signedOut).toBe(false);
  // Clearing the account also clears its sharing answer and entitlement.
  await forgetAccount();
  expect(kept()).toMatchObject({ account: { id: 'local' }, sharing: null, paid: false, pro: null });
  actor.stop();
});
