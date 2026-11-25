import { eq, inArray } from 'drizzle-orm';
import {
  check,
  index,
  integer,
  primaryKey,
  sqliteTable,
  text,
  uniqueIndex,
} from 'drizzle-orm/sqlite-core';

export const challenges = sqliteTable(
  'challenges',
  {
    id: text('id').notNull(),
    owner: text('owner').notNull(),
    visibility: text('visibility', { enum: ['private', 'public'] }).notNull(),
    currentVersionId: text('current_version_id').notNull(),
    retiredAt: integer('retired_at'),
    origin: text('origin', { enum: ['coach'] }),
  },
  (t) => [
    primaryKey({ columns: [t.id] }),
    check('challenges_visibility', inArray(t.visibility, t.visibility.enumValues).inlineParams()),
  ],
);

export const challengeVersions = sqliteTable(
  'challenge_versions',
  {
    id: text('id').notNull(),
    challengeId: text('challenge_id')
      .notNull()
      .references(() => challenges.id),
    number: integer('number').notNull(),
    name: text('name').notNull(),
    days: integer('days').notNull(),
    dailyTotal: integer('daily_total', { mode: 'boolean' }).notNull(),
    restartOnMiss: integer('restart_on_miss', { mode: 'boolean' }).notNull(),
    plan: text('plan', { mode: 'json' }).notNull(),
    createdAt: integer('created_at').notNull(),
  },
  (t) => [primaryKey({ columns: [t.id] }), index('challenge_versions_challenge').on(t.challengeId)],
);

export const runs = sqliteTable(
  'runs',
  {
    id: text('id').notNull(),
    challengeId: text('challenge_id')
      .notNull()
      .references(() => challenges.id),
    pinnedVersionId: text('pinned_version_id').references(() => challengeVersions.id),
    groupChallengeId: text('group_challenge_id'),
    startedOn: text('started_on').notNull(),
    endedOn: text('ended_on'),
    endReason: text('end_reason', { enum: ['left'] }),
    leaveReason: text('leave_reason', {
      enum: ['too_hard', 'too_easy', 'no_time', 'bored', 'hurt'],
    }),
  },
  (t) => [primaryKey({ columns: [t.id] }), index('runs_challenge').on(t.challengeId)],
);

export const workouts = sqliteTable(
  'workouts',
  {
    id: text('id').notNull(),
    runId: text('run_id').references(() => runs.id),
    versionId: text('version_id').references(() => challengeVersions.id),
    day: text('day').notNull(),
    status: text('status', { enum: ['open', 'done'] }).notNull(),
    startedAt: integer('started_at').notNull(),
    endedAt: integer('ended_at'),
    tzOffsetMin: integer('tz_offset_min').notNull(),
    tz: text('tz').notNull(),
    appVersion: text('app_version').notNull(),
    effort: text('effort', { enum: ['easy', 'okay', 'hard'] }),
  },
  (t) => [
    primaryKey({ columns: [t.id] }),
    check('workouts_status', inArray(t.status, t.status.enumValues).inlineParams()),
    uniqueIndex('workouts_one_open').on(t.status).where(eq(t.status, 'open').inlineParams()),
    index('workouts_run_day').on(t.runId, t.day),
    index('workouts_day').on(t.day),
  ],
);

export const sets = sqliteTable(
  'sets',
  {
    id: text('id').notNull(),
    workoutId: text('workout_id')
      .notNull()
      .references(() => workouts.id, { onDelete: 'cascade' }),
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
  },
  (t) => [
    primaryKey({ columns: [t.id] }),
    uniqueIndex('sets_workout_step').on(t.workoutId, t.planStep),
  ],
);

export const streakEvents = sqliteTable(
  'streak_events',
  {
    id: text('id').notNull(),
    day: text('day').notNull(),
    kind: text('kind', { enum: ['earned', 'used'] }).notNull(),
    createdAt: integer('created_at').notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.id] }),
    check('streak_events_kind', inArray(t.kind, t.kind.enumValues).inlineParams()),
  ],
);

export const settings = sqliteTable(
  'settings',
  {
    key: text('key').notNull(),
    value: text('value', { mode: 'json' }).notNull(),
  },
  (t) => [primaryKey({ columns: [t.key] })],
);

export const cloudVideos = sqliteTable(
  'cloud_videos',
  {
    setId: text('set_id').notNull(),
    take: integer('take').notNull(),
    type: text('type', { enum: ['mp4', 'mov'] }).notNull(),
  },
  (t) => [primaryKey({ columns: [t.setId, t.take] })],
);

export const outbox = sqliteTable('outbox', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  entity: text('entity').notNull(),
  entityId: text('entity_id').notNull(),
  op: text('op').notNull(),
  payload: text('payload', { mode: 'json' }).notNull(),
  createdAt: integer('created_at').notNull(),
  tries: integer('tries').notNull().default(0),
  lastError: text('last_error'),
});

export const syncCursors = sqliteTable(
  'sync_cursors',
  {
    stream: text('stream').notNull(),
    cursor: text('cursor').notNull(),
  },
  (t) => [primaryKey({ columns: [t.stream] })],
);
