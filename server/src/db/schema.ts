import { inArray, sql } from 'drizzle-orm';
import {
  check,
  index,
  integer,
  primaryKey,
  sqliteTable,
  text,
  uniqueIndex,
} from 'drizzle-orm/sqlite-core';

import { LEAVE_REASONS } from '@/challenges/leave-reason';
import { EFFORTS } from '@/workout/effort';

import { user } from './auth-schema';

export * from './auth-schema';

export const consents = sqliteTable(
  'consents',
  {
    id: text('id').notNull(),
    userId: text('user_id').notNull(),
    kind: text('kind', { enum: ['traces', 'video', 'ads'] }).notNull(),
    policyVersion: text('policy_version').notNull(),
    grantedAt: integer('granted_at').notNull(),
    withdrawnAt: integer('withdrawn_at'),
  },
  (t) => [
    primaryKey({ columns: [t.id] }),
    uniqueIndex('consents_in_force')
      .on(t.userId, t.kind)
      .where(sql`${t.withdrawnAt} is null`),
    check('consents_kind', inArray(t.kind, t.kind.enumValues).inlineParams()),
  ],
);

export const consentDeliveries = sqliteTable(
  'consent_deliveries',
  {
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    installId: text('install_id').notNull(),
    kind: text('kind', { enum: consents.kind.enumValues }).notNull(),
    sequence: integer('sequence').notNull(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.installId, t.kind] })],
);

export const deletions = sqliteTable(
  'deletions',
  {
    userId: text('user_id').notNull(),
    requestedAt: integer('requested_at').notNull(),
    leavesOn: text('leaves_on'),
    purgedAt: integer('purged_at'),
  },
  (t) => [primaryKey({ columns: [t.userId] })],
);

const synced = { userId: text('user_id').notNull(), id: text('id').notNull() };
const received = { receivedAt: integer('received_at').notNull() };

export const challenges = sqliteTable(
  'challenges',
  {
    ...synced,
    visibility: text('visibility', { enum: ['private', 'public'] }).notNull(),
    currentVersionId: text('current_version_id').notNull(),
    retiredAt: integer('retired_at'),
    origin: text('origin', { enum: ['coach'] }),
    ...received,
  },
  (t) => [primaryKey({ columns: [t.userId, t.id] })],
);

export const challengeVersions = sqliteTable(
  'challenge_versions',
  {
    ...synced,
    challengeId: text('challenge_id').notNull(),
    number: integer('number').notNull(),
    name: text('name').notNull(),
    days: integer('days').notNull(),
    dailyTotal: integer('daily_total', { mode: 'boolean' }).notNull(),
    restartOnMiss: integer('restart_on_miss', { mode: 'boolean' }).notNull(),
    plan: text('plan', { mode: 'json' }).notNull(),
    createdAt: integer('created_at').notNull(),
    ...received,
  },
  (t) => [primaryKey({ columns: [t.userId, t.id] })],
);

export const runs = sqliteTable(
  'runs',
  {
    ...synced,
    challengeId: text('challenge_id').notNull(),
    pinnedVersionId: text('pinned_version_id'),
    groupChallengeId: text('group_challenge_id'),
    startedOn: text('started_on').notNull(),
    endedOn: text('ended_on'),
    endReason: text('end_reason', { enum: ['left'] }),
    leaveReason: text('leave_reason', { enum: LEAVE_REASONS }),
    ...received,
  },
  (t) => [primaryKey({ columns: [t.userId, t.id] })],
);

export const workouts = sqliteTable(
  'workouts',
  {
    ...synced,
    runId: text('run_id'),
    versionId: text('version_id'),
    day: text('day').notNull(),
    startedAt: integer('started_at').notNull(),
    endedAt: integer('ended_at'),
    tzOffsetMin: integer('tz_offset_min').notNull(),
    tz: text('tz').notNull(),
    proofUntil: integer('proof_until').notNull(),
    appVersion: text('app_version').notNull(),
    effort: text('effort', { enum: EFFORTS }),
    ...received,
  },
  (t) => [primaryKey({ columns: [t.userId, t.id] })],
);

export const sets = sqliteTable(
  'sets',
  {
    ...synced,
    workoutId: text('workout_id').notNull(),
    planStep: integer('plan_step').notNull(),
    exercise: text('exercise').notNull(),
    goal: text('goal', { mode: 'json' }).notNull(),
    reps: integer('reps').notNull(),
    noReps: integer('no_reps').notNull(),
    heldMs: integer('held_ms').notNull(),
    startedAt: integer('started_at').notNull(),
    endedAt: integer('ended_at').notNull(),
    counterVersion: text('counter_version').notNull(),
    attempts: text('attempts', { mode: 'json' }).notNull(),
    metrics: text('metrics', { mode: 'json' }),
    ...received,
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.id] }),
    uniqueIndex('sets_workout_step').on(t.userId, t.workoutId, t.planStep),
    index('sets_ended').on(t.endedAt),
  ],
);

export const streakEvents = sqliteTable(
  'streak_events',
  {
    ...synced,
    day: text('day').notNull(),
    kind: text('kind', { enum: ['earned', 'used'] }).notNull(),
    createdAt: integer('created_at').notNull(),
    ...received,
  },
  (t) => [primaryKey({ columns: [t.userId, t.id] })],
);

export const changes = sqliteTable(
  'changes',
  {
    seq: integer('seq').primaryKey({ autoIncrement: true }),
    userId: text('user_id').notNull(),
    entity: text('entity', {
      enum: [
        'challenge',
        'challenge_version',
        'run',
        'workout',
        'streak_event',
        'video',
        'video_backup',
      ],
    }).notNull(),
    entityId: text('entity_id').notNull(),
  },
  (t) => [
    uniqueIndex('changes_row').on(t.userId, t.entity, t.entityId),
    index('changes_pull').on(t.userId, t.seq),
  ],
);

export const syncUsage = sqliteTable(
  'sync_usage',
  {
    userId: text('user_id').notNull(),
    day: text('day').notNull(),
    bytes: integer('bytes').notNull(),
  },
  (t) => [primaryKey({ columns: [t.userId] })],
);

export const traces = sqliteTable(
  'traces',
  {
    userId: text('user_id').notNull(),
    setId: text('set_id').notNull(),
    writeId: text('write_id').notNull(),
    bytes: integer('bytes').notNull(),
    uploadedAt: integer('uploaded_at').notNull(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.setId] })],
);

export const videos = sqliteTable(
  'videos',
  {
    userId: text('user_id').notNull(),
    setId: text('set_id').notNull(),
    take: integer('take').notNull(),
    type: text('type', { enum: ['mp4', 'mov'] }).notNull(),
    key: text('key').notNull(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.setId, t.take] }), index('videos_key').on(t.key)],
);

export const videoBackups = sqliteTable(
  'video_backups',
  {
    userId: text('user_id').notNull(),
    backingUp: integer('backing_up', { mode: 'boolean' }).notNull(),
    generation: text('generation')
      .notNull()
      .default('')
      .$defaultFn(() => crypto.randomUUID()),
  },
  (t) => [primaryKey({ columns: [t.userId] })],
);

export const videoSweep = sqliteTable(
  'video_sweep',
  {
    id: integer('id').primaryKey(),
    cutoff: integer('cutoff').notNull().default(0),
    objectsAfter: text('objects_after').notNull().default(''),
    uploadsAfter: text('uploads_after').notNull().default(''),
    lastIssuedAt: integer('last_issued_at').notNull().default(0),
  },
  (t) => [check('video_sweep_singleton', sql`${t.id} = 1`)],
);

export const videoKeepers = sqliteTable(
  'video_keepers',
  {
    userId: text('user_id').notNull(),
    checkedAt: integer('checked_at').notNull(),
    proEndedAt: integer('pro_ended_at'),
  },
  (t) => [primaryKey({ columns: [t.userId] })],
);

export const coachReviews = sqliteTable(
  'coach_reviews',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    userId: text('user_id').notNull(),
    writtenOn: text('written_on').notNull(),
    month: text('month', { mode: 'json' }).notNull(),
    review: text('review', { mode: 'json' }).notNull(),
    next: text('next', { mode: 'json' }),
    createdAt: integer('created_at').notNull(),
  },
  (t) => [index('coach_reviews_created').on(t.userId, t.createdAt)],
);

export const coachJobs = sqliteTable(
  'coach_jobs',
  {
    id: text('id').primaryKey(),
    userId: text('user_id').notNull(),
    kind: text('kind', { enum: ['review', 'next'] }).notNull(),
    status: text('status', { enum: ['running', 'written', 'refused', 'failed'] }).notNull(),
    reviewId: integer('review_id'),
    createdAt: integer('created_at').notNull(),
    finishedAt: integer('finished_at'),
  },
  (t) => [
    index('coach_jobs_created').on(t.userId, t.createdAt),
    uniqueIndex('coach_jobs_running_kind')
      .on(t.userId, t.kind)
      .where(sql`${t.status} = 'running'`),
  ],
);

export const proUntil = sqliteTable(
  'pro_until',
  {
    userId: text('user_id').notNull(),
    until: integer('until').notNull(),
  },
  (t) => [primaryKey({ columns: [t.userId] })],
);

export const nicknames = sqliteTable('nicknames', {
  userId: text('user_id').primaryKey(),
  name: text('name').notNull(),
  key: text('key').notNull().unique(),
  createdAt: integer('created_at').notNull(),
});

export const arenas = sqliteTable(
  'arenas',
  {
    id: text('id').primaryKey(),
    ownerId: text('owner_id').notNull(),
    code: text('code').notNull().unique(),
    name: text('name').notNull(),
    plan: text('plan', { mode: 'json' }).notNull(),
    days: integer('days').notNull(),
    dailyTotal: integer('daily_total', { mode: 'boolean' }).notNull(),
    endless: integer('endless', { mode: 'boolean' }).notNull(),
    public: integer('public', { mode: 'boolean' }).notNull().default(true),
    startsOn: text('starts_on').notNull(),
    stake: integer('stake').notNull(),
    size: integer('size').notNull(),
    cancelled: text('cancelled', { enum: ['organizer', 'tooFew'] }),
    endedOn: text('ended_on'),
    judgedThrough: integer('judged_through').notNull().default(0),
    winners: integer('winners'),
  },
  (t) => [
    index('arenas_owner').on(t.ownerId),
    index('arenas_open').on(t.endedOn, t.startsOn),
    index('arenas_listed').on(t.public, t.endedOn, t.startsOn),
  ],
);

export const arenaPeople = sqliteTable(
  'arena_people',
  {
    arenaId: text('arena_id').notNull(),
    userId: text('user_id').notNull(),
    joinedAt: integer('joined_at').notNull(),
    joinedOn: text('joined_on').notNull(),
    alias: integer('alias').notNull(),
    stake: integer('stake').notNull(),
    outDay: integer('out_day'),
    leftOn: integer('left_on'),
    payout: integer('payout'),
    seenAt: integer('seen_at'),
  },
  (t) => [primaryKey({ columns: [t.arenaId, t.userId] }), index('arena_people_user').on(t.userId)],
);

export const stakeRefunds = sqliteTable(
  'stake_refunds',
  {
    userId: text('user_id').notNull(),
    stakedOn: text('staked_on').notNull(),
    stake: integer('stake').notNull(),
    refundedOn: text('refunded_on').notNull(),
  },
  (t) => [index('stake_refunds_user').on(t.userId)],
);

export const waitlist = sqliteTable(
  'waitlist',
  {
    email: text('email').notNull(),
    platform: text('platform', { enum: ['android', 'ios'] }).notNull(),
    joinedAt: integer('joined_at').notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.email, t.platform] }),
    check('waitlist_platform', inArray(t.platform, t.platform.enumValues).inlineParams()),
  ],
);
