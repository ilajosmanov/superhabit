import { z } from 'zod';

import { addDays, type Day } from '@/lib/day';
import { MAX_DAYS, readChallengePlan } from '@/workout/plan/plan';

export const tier = z.enum(['bronze', 'silver', 'gold']);
export type Tier = z.infer<typeof tier>;

export const MIN_STAKE = 5;
export const MAX_STAKE = 100;
export const MIN_SIZE = 2;
export const MAX_SIZE = 15;
export const ENDLESS_DAYS = 90;
// shortcut: a start at most 60 days ahead, lift it if people ask to plan further out
export const START_AHEAD = 60;
// shortcut: the public list shows the first 50 open arenas by start, page it once more are open at once
export const MAX_LISTED = 50;
export const FACES = 3;
export const KARMA_PER_DAY = 10;
export const TIERS: Record<Tier, number> = { bronze: 0, silver: 300, gold: 1000 };

export const NICKNAME = /^[a-z][a-z0-9._]{2,19}$/i;

export const nicknameShape = (name: string) =>
  name.length < 3
    ? 'short'
    : name.length > 20
      ? 'long'
      : NICKNAME.test(name)
        ? null
        : /^[a-z]/i.test(name)
          ? 'characters'
          : 'start';

export { PHONE_DATE } from '@/lib/day';

const dateAt = (now: number, hours: number): Day =>
  new Date(now + hours * 3_600_000).toISOString().slice(0, 10);
export const firstToday = (now: number) => dateAt(now, -12);
export const lastToday = (now: number) => dateAt(now, 14);

export const phoneDate = (value: string | undefined, now: number): Day | null =>
  value !== undefined &&
  /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  addDays(value, 0) === value &&
  value >= firstToday(now) &&
  value <= lastToday(now)
    ? value
    : null;

type Timing = { startsOn: Day; days: number; endless: boolean };

export const lengthOf = ({ days, endless }: Omit<Timing, 'startsOn'>) =>
  endless ? ENDLESS_DAYS : days;

export const lastDay = (arena: Timing) => addDays(arena.startsOn, lengthOf(arena) - 1);

export const lastStart = (today: Day) => addDays(today, START_AHEAD);

export const startOpen = (today: Day, startsOn: Day) =>
  startsOn >= today && startsOn <= lastStart(today);

export const challengeDay = ({ days }: { days: number }, arenaDay: number) =>
  ((arenaDay - 1) % days) + 1;

type Copied = { plan: unknown; days: number; dailyTotal: boolean };

export const arenaPlan = (arena: Copied) =>
  readChallengePlan(arena.plan, arena.days, arena.dailyTotal);

export const nickname = z.string().regex(NICKNAME);

export const newArena = z
  .object({
    id: z.uuid(),
    name: z.string().trim().min(1).max(100),
    plan: z.json(),
    days: z.int().min(1).max(MAX_DAYS),
    dailyTotal: z.boolean(),
    endless: z.boolean(),
    public: z.boolean(),
    startsOn: z.iso.date(),
    stake: z.int().min(MIN_STAKE).max(MAX_STAKE),
    size: z.int().min(MIN_SIZE).max(MAX_SIZE),
  })
  .refine((arena) => arenaPlan(arena) !== null, 'plan must be a valid challenge for its days');
export type NewArena = z.input<typeof newArena>;

export const leaving = z.object({ refund: z.boolean() });
export const seen = z.object({ ids: z.array(z.string().max(64)).max(100) });
export const naming = z.object({ name: z.string().trim().max(100) });

export const problem = z.enum([
  'clock',
  'signIn',
  'notOrganizer',
  'gone',
  'started',
  'full',
  'karma',
  'cancelled',
  'over',
  'start',
  'nickname',
  'limit',
  'taken',
  'set',
  'busy',
]);
export type Problem = z.infer<typeof problem>;

export const refusal = z.object({ problem });
export type Refusal = z.infer<typeof refusal>;

export const STATUS = {
  clock: 400,
  signIn: 403,
  notOrganizer: 403,
  gone: 404,
  started: 409,
  full: 409,
  karma: 409,
  cancelled: 409,
  over: 409,
  start: 409,
  nickname: 409,
  limit: 409,
  taken: 409,
  set: 409,
  busy: 409,
} as const satisfies Record<Problem, 400 | 403 | 404 | 409>;

const day = z.string();
const copy = {
  name: z.string(),
  plan: z.unknown(),
  days: z.number(),
  dailyTotal: z.boolean(),
  endless: z.boolean(),
  public: z.boolean(),
  startsOn: day,
};
const today = z.enum(['done', 'pending', 'rest']).nullable();

export const card = z.object({
  id: z.string(),
  ...copy,
  stake: z.number(),
  size: z.number(),
  joined: z.number(),
  stillIn: z.number(),
  pot: z.number(),
  state: z.enum(['waiting', 'running', 'judging']),
  day: z.number().nullable(),
  you: z.object({ status: z.enum(['in', 'out']), today }),
  faces: z.array(z.string()).max(FACES),
});
export type Card = z.infer<typeof card>;

export const result = z.object({
  id: z.string(),
  ...copy,
  endedOn: day,
  cancelled: z.enum(['you', 'organizer', 'tooFew']).nullable(),
  size: z.number(),
  place: z.number().nullable(),
  outDay: z.number().nullable(),
  left: z.boolean(),
  stake: z.number(),
  payout: z.number(),
  pot: z.number(),
  winners: z.number(),
});
export type Result = z.infer<typeof result>;

const totals = z.object({ count: z.number(), lasted: z.number(), karma: z.number() });
export type Totals = z.infer<typeof totals>;

export const listing = z
  .object({
    code: z.string(),
    ...copy,
    stake: z.number(),
    size: z.number(),
    joined: z.number(),
  })
  .omit({ plan: true });
export type Listing = z.infer<typeof listing>;

export const publicList = z.object({ listed: z.array(listing).max(MAX_LISTED) });
export type PublicList = z.infer<typeof publicList>;

export const overview = z.object({
  free: z.number(),
  reserved: z.number(),
  tier,
  nickname: z.string().nullable(),
  season: z.object({ month: z.string(), droppedFrom: tier.nullable() }),
  mine: z.array(card),
  organizing: z.boolean().default(false),
  listed: z.array(listing).max(MAX_LISTED),
  finished: totals,
  results: z.array(result),
});
export type Overview = z.infer<typeof overview>;

export const history = z.object({ totals, rows: z.array(result) });
export type History = z.infer<typeof history>;

export const person = z.object({
  name: z.string(),
  alias: z.boolean(),
  tier,
  you: z.boolean(),
  organizer: z.boolean(),
  status: z.enum(['in', 'out']),
  outDay: z.number().nullable(),
  left: z.boolean(),
  today,
});
export type Person = z.infer<typeof person>;

export const detail = card.extend({
  state: z.enum(['waiting', 'running', 'judging', 'ended', 'cancelled']),
  code: z.string(),
  canCancel: z.boolean(),
  people: z.array(person),
  result: result.nullable(),
});
export type Detail = z.infer<typeof detail>;

export const invite = z.object({
  id: z.string(),
  ...copy,
  stake: z.number(),
  size: z.number(),
  joined: z.number(),
  stillIn: z.number(),
  pot: z.number(),
  state: detail.shape.state,
  day: z.number().nullable(),
  people: z.array(person),
  member: z.boolean(),
  problem: problem
    .extract(['signIn', 'nickname', 'started', 'full', 'karma', 'cancelled'])
    .nullable(),
  free: z.number(),
});
export type Invite = z.infer<typeof invite>;

export const nicknameCheck = z.object({ free: z.boolean(), ideas: z.array(z.string()) });
export type NicknameCheck = z.infer<typeof nicknameCheck>;
