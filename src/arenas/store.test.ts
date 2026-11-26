import { beforeAll, beforeEach, describe, expect, it, vi } from 'vite-plus/test';

import { saveAnswer, savedAnswer } from './store';
import { writeAccount } from '@/storage/account';
import { transact } from '@/storage/changes';
import { db, migrateDatabase } from '@/storage/__fixtures__/database';
import * as schema from '@/storage/schema';

vi.mock('@/storage/database', () => import('@/storage/__fixtures__/database'));

const signIn = (id: string) => transact((tx) => writeAccount(tx, { id, name: id, image: null }));

beforeAll(migrateDatabase);
beforeEach(() => db().delete(schema.settings).run());

describe('saved arena answers', () => {
  it('keeps each account’s answers to itself', () => {
    signIn('ann');
    saveAnswer('overview', { free: 480 });
    expect(savedAnswer('overview')).toEqual({ free: 480 });
    signIn('bo');
    expect(savedAnswer('overview')).toBeNull();
    signIn('ann');
    saveAnswer('overview', null);
    expect(savedAnswer('overview')).toBeNull();
  });
});
