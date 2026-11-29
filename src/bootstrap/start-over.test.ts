import { beforeEach, describe, expect, it, vi } from 'vite-plus/test';

import { startOver } from './start-over';
import { cloudVideoRows, keepCloudVideo, keepVideoBackup, videoBackup } from '@/account/store';
import { FULL } from '@/coach/__fixtures__/reports';
import { kept, keepReport } from '@/coach/store';
import { db, migrateDatabase } from '@/storage/__fixtures__/database';
import { transact } from '@/storage/changes';
import { account, writeAccount } from '@/storage/account';
import { POLICY_VERSION, sharing, writeSharing } from '@/storage/consent';
import { clearDatabase } from '@/storage/clear';
import * as schema from '@/storage/schema';

vi.mock('expo-file-system', () => ({
  Paths: { document: 'documents' },
  Directory: class {
    exists = false;
  },
}));
vi.mock('expo', () => ({ uuid: { v4: () => crypto.randomUUID() } }));
vi.mock('expo-network', () => ({}));
vi.mock('@/account/auth-client', () => ({}));
const server = vi.hoisted(() => {
  const state: { deleted: boolean | null; asked: unknown[] } = { deleted: false, asked: [] };
  return state;
});
vi.mock('@/account/call', () => ({
  call: async (path: string, init: { body: unknown }) => {
    server.asked.push([path, init.body]);
    if (server.deleted === null) throw new TypeError('Network request failed');
    return { deleted: server.deleted };
  },
}));
vi.mock('reprepgo-gzip-file', () => ({}));
vi.mock('expo-constants', () => ({ default: { expoConfig: { version: '1.0.0' } } }));
vi.mock('@/storage/database', () => import('@/storage/__fixtures__/database'));

const version = (id: string, number: number) => ({
  id,
  challengeId: 'c1',
  number,
  name: 'Morning squats',
  days: 30,
  dailyTotal: false,
  restartOnMiss: true,
  plan: [{ steps: [{ exercise: 'squat', goal: { type: 'reps', n: 10 } }], rounds: 3 }],
  createdAt: number,
});
const set = {
  id: 's1',
  workoutId: 'w1',
  planStep: 0,
  exercise: 'squat',
  goal: { type: 'reps', n: 10 },
  reps: 10,
  noReps: 0,
  heldMs: 0,
  startedAt: 1,
  endedAt: 2,
  counterVersion: '1.0.0',
  attempts: [],
  metrics: null,
};
const outbox = () => db().select().from(schema.outbox).all();

describe('an anonymous user the server no longer has', () => {
  beforeEach(async () => {
    await migrateDatabase();
    transact((tx) => {
      clearDatabase(tx);
      writeAccount(tx, { id: 'anon', name: '', image: null, anonymous: true, signedOut: true });
      tx.insert(schema.challenges)
        .values([
          {
            id: 'c1',
            owner: 'local',
            visibility: 'private',
            currentVersionId: 'v2',
            retiredAt: 9,
            origin: 'coach',
          },
          { id: 'ours', owner: 'reprepgo', visibility: 'public', currentVersionId: 'o1' },
        ])
        .run();
      tx.insert(schema.challengeVersions)
        .values([version('v2', 2), version('v1', 1), { ...version('o1', 1), challengeId: 'ours' }])
        .run();
      tx.insert(schema.runs)
        .values({
          id: 'r1',
          challengeId: 'c1',
          pinnedVersionId: null,
          groupChallengeId: null,
          startedOn: '2026-11-10',
          endedOn: '2026-11-12',
          endReason: 'left',
          leaveReason: 'no_time',
        })
        .run();
      tx.insert(schema.workouts)
        .values({
          id: 'w1',
          runId: 'r1',
          versionId: 'v1',
          day: '2026-11-11',
          status: 'done',
          startedAt: 1,
          endedAt: 2,
          tzOffsetMin: 120,
          tz: 'Europe/Tallinn',
          appVersion: '1.0.0',
          effort: 'hard',
        })
        .run();
      tx.insert(schema.sets).values(set).run();
      tx.insert(schema.streakEvents)
        .values({ id: 'earned:2026-11-11', day: '2026-11-11', kind: 'earned', createdAt: 1 })
        .run();
      writeSharing(tx, { traces: true, policyVersion: POLICY_VERSION });
    });
  });

  it('restored without its session (a new phone), goes back to local with the whole history queued as it was made', async () => {
    server.deleted = false;
    await startOver();
    expect(server.asked.at(-1)).toEqual(['/deleted', { id: 'anon' }]);
    expect(account()).toMatchObject({ id: 'local', anonymous: true });
    expect(sharing()).toBeNull();
    expect(outbox().map(({ entity, op, payload }) => [entity, op, payload])).toEqual([
      [
        'challenge',
        'create',
        {
          id: 'c1',
          owner: 'local',
          visibility: 'private',
          currentVersionId: 'v1',
          origin: 'coach',
          version: version('v1', 1),
        },
      ],
      ['challenge', 'edit', { version: version('v2', 2) }],
      ['challenge', 'archive', { retiredAt: 9 }],
      [
        'run',
        'join',
        expect.objectContaining({ id: 'r1', endedOn: null, endReason: null, leaveReason: null }),
      ],
      ['run', 'leave', { endedOn: '2026-11-12', endReason: 'left', leaveReason: 'no_time' }],
      [
        'workout',
        'done',
        { workout: expect.objectContaining({ id: 'w1', effort: 'hard', sets: [set] }) },
      ],
      ['streak_event', 'add', { event: expect.objectContaining({ id: 'earned:2026-11-11' }) }],
    ]);

    await startOver();
    expect(outbox()).toHaveLength(7);
  });

  it('deleted on the web, goes back to local keeping its history here but sending none of it again', async () => {
    server.deleted = true;
    await startOver();
    expect(account()).toMatchObject({ id: 'local', anonymous: true });
    expect(outbox()).toEqual([]);
    expect(db().select().from(schema.workouts).all()).toHaveLength(1);
    server.deleted = false;
  });

  it("offline, can't tell whether it was deleted, so changes nothing and tries again later", async () => {
    server.deleted = null;
    await expect(startOver()).rejects.toThrow('Network request failed');
    expect(account()).toMatchObject({ id: 'anon', signedOut: true });
    expect(outbox()).toEqual([]);
    server.deleted = false;
  });

  it('drops what it knew of its cloud videos, which the server deleted with it', async () => {
    keepVideoBackup({ on: true, mobileData: true });
    keepCloudVideo({ setId: 's1', take: 0, type: 'mp4' });
    await startOver();
    expect(cloudVideoRows()).toEqual([]);
    expect(videoBackup()).toEqual({ on: false, mobileData: false });
  });

  it("drops the coach's review, which belongs to the account it leaves", async () => {
    keepReport(FULL);
    await startOver();
    expect(kept()).toBeNull();
  });
});
