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

export const deletions = sqliteTable(
  'deletions',
  {
    userId: text('user_id').notNull(),
    requestedAt: integer('requested_at').notNull(),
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
  },
  (t) => [primaryKey({ columns: [t.userId] })],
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
    nextAsked: integer('next_asked').notNull().default(0),
    createdAt: integer('created_at').notNull(),
  },
  (t) => [index('coach_reviews_created').on(t.userId, t.createdAt)],
);

export const leagueWeeks = sqliteTable(
  'league_weeks',
  {
    userId: text('user_id').notNull(),
    week: text('week').notNull(),
    league: text('league', { enum: ['bronze', 'silver', 'gold'] }).notNull(),
    cohort: integer('cohort').notNull(),
    points: integer('points'),
    rank: integer('rank'),
    move: text('move', { enum: ['up', 'down', 'stay'] }),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.week] }),
    index('league_weeks_board').on(t.week, t.league, t.cohort),
  ],
);

export const leagueCloses = sqliteTable('league_closes', {
  week: text('week').primaryKey(),
  closedAt: integer('closed_at').notNull(),
});

export const proUntil = sqliteTable(
  'pro_until',
  {
    userId: text('user_id').notNull(),
    until: integer('until').notNull(),
  },
  (t) => [primaryKey({ columns: [t.userId] })],
);

export const leaderboardChoices = sqliteTable(
  'leaderboard_choices',
  {
    userId: text('user_id').notNull(),
    visible: integer('visible', { mode: 'boolean' }).notNull(),
    chosenAt: integer('chosen_at').notNull(),
  },
  (t) => [primaryKey({ columns: [t.userId] })],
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
