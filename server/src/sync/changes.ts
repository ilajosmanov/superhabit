import { z } from 'zod';
import { LEAVE_REASONS } from '@/challenges/leave-reason';
import { isTimestamp } from '@/lib/day';
import { EFFORTS } from '@/workout/effort';
import { MAX_DAYS, MAX_GOAL, MAX_SETS, readChallengePlan } from '@/workout/plan/plan';

const id = z.string().min(1).max(64);
const FIRST_DAY = '2026-01-01';
const day = z.iso.date().refine((value) => value >= FIRST_DAY, `must be ${FIRST_DAY} or later`);
const instant = z.int().nonnegative().refine(isTimestamp, 'must be a representable timestamp');
const count = z.int().nonnegative();
const label = z.string().max(100);
const KB = 1024;
const json = (max: number) =>
  z.json().refine((value) => JSON.stringify(value).length <= max, `must be at most ${max / KB} KB`);
const effort = z.enum(EFFORTS);
const leaveReason = z.enum(LEAVE_REASONS).nullable().default(null);
const notNull = <T extends z.ZodType>(schema: T) =>
  schema.refine((value) => value !== null, 'must not be null');

const version = z
  .object({
    id,
    challengeId: id,
    number: z.int().positive(),
    name: z.string().max(200),
    days: z.int().positive().max(MAX_DAYS),
    dailyTotal: z.boolean(),
    restartOnMiss: z.boolean(),
    plan: notNull(json(64 * KB)),
    createdAt: instant,
  })
  .refine(
    (v) => readChallengePlan(v.plan, v.days, v.dailyTotal) !== null,
    `plan must be a valid challenge prescription with at most ${MAX_SETS} sets per workout`,
  );

const run = z.object({
  id,
  challengeId: id,
  pinnedVersionId: id.nullable(),
  groupChallengeId: id.nullable(),
  startedOn: day,
  endedOn: day.nullable(),
  endReason: z.literal('left').nullable(),
  leaveReason,
});

const set = z.object({
  id,
  workoutId: id,
  planStep: count.max(2 * MAX_SETS - 1),
  exercise: label,
  goal: notNull(json(KB)),
  reps: count.max(MAX_GOAL),
  noReps: count.max(MAX_GOAL),
  heldMs: count.max(24 * 60 * 60 * 1000),
  startedAt: instant,
  endedAt: instant,
  counterVersion: label,
  attempts: notNull(z.json()),
  metrics: json(16 * KB).nullable(),
});

const workout = z.object({
  id,
  runId: id.nullable(),
  versionId: id.nullable(),
  day,
  startedAt: instant,
  endedAt: instant.nullable(),
  tzOffsetMin: z.int().min(-840).max(840),
  tz: label,
  appVersion: label,
  effort: effort.nullable().default(null),
  sets: z.array(set).max(MAX_SETS),
});

const streakEvent = z.object({
  id,
  day,
  kind: z.enum(['earned', 'used']),
  createdAt: instant,
});

const anyChange = z.discriminatedUnion('op', [
  z.object({
    entity: z.literal('challenge'),
    op: z.literal('create'),
    entityId: id,
    payload: z.object({
      id,
      visibility: z.enum(['private', 'public']),
      currentVersionId: id,
      origin: z.literal('coach').nullable().default(null),
      version,
    }),
  }),
  z.object({
    entity: z.literal('challenge'),
    op: z.literal('edit'),
    entityId: id,
    payload: z.object({ version }),
  }),
  z.object({ entity: z.literal('run'), op: z.literal('join'), entityId: id, payload: run }),
  z.object({
    entity: z.literal('challenge'),
    op: z.literal('archive'),
    entityId: id,
    payload: z.object({ retiredAt: instant }),
  }),
  z.object({
    entity: z.literal('run'),
    op: z.literal('leave'),
    entityId: id,
    payload: z.object({ endedOn: day, endReason: z.literal('left'), leaveReason }),
  }),
  z.object({
    entity: z.literal('workout'),
    op: z.literal('done'),
    entityId: id,
    payload: z.object({ workout }),
  }),
  z.object({
    entity: z.literal('workout'),
    op: z.literal('effort'),
    entityId: id,
    payload: z.object({ effort }),
  }),
  z.object({
    entity: z.literal('streak_event'),
    op: z.literal('add'),
    entityId: id,
    payload: z.object({ event: streakEvent }),
  }),
  z.object({
    entity: z.literal('video_backup'),
    op: z.literal('set'),
    entityId: z.literal('mine'),
    payload: z.object({ on: z.boolean() }),
  }),
]);
export const change = anyChange.refine(matches, 'the ids in the payload must match entityId');
export type Change = z.infer<typeof anyChange>;

function matches(c: Change) {
  switch (c.op) {
    case 'create':
      return (
        c.payload.id === c.entityId &&
        c.payload.version.challengeId === c.entityId &&
        c.payload.version.id === c.payload.currentVersionId
      );
    case 'edit':
      return c.payload.version.challengeId === c.entityId;
    case 'join':
      return c.payload.id === c.entityId;
    case 'leave':
    case 'archive':
    case 'effort':
      return true;
    case 'done':
      return (
        c.payload.workout.id === c.entityId &&
        c.payload.workout.sets.every((s) => s.workoutId === c.entityId)
      );
    case 'add':
      return c.payload.event.id === c.entityId;
    case 'set':
      return true;
  }
}
