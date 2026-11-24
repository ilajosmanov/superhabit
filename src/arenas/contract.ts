import { z } from 'zod';

export const tier = z.enum(['bronze', 'silver', 'gold']);
export type Tier = z.infer<typeof tier>;

const day = z.string();
const days = z.number().nullable();
const today = z.enum(['done', 'pending']).nullable();

export const card = z.object({
  id: z.string(),
  name: z.string(),
  plan: z.unknown(),
  days,
  startsOn: day,
  stake: z.number(),
  size: z.number(),
  joined: z.number(),
  stillIn: z.number(),
  pot: z.number(),
  state: z.enum(['waiting', 'running', 'judging']),
  day: z.number().nullable(),
  you: z.object({ status: z.enum(['in', 'out']), today }),
  faces: z.array(z.string().nullable()),
});
export type Card = z.infer<typeof card>;

export const result = z.object({
  id: z.string(),
  name: z.string(),
  plan: z.unknown(),
  days,
  endedOn: day,
  state: z.enum(['ended', 'cancelled']),
  size: z.number(),
  lasted: z.number(),
  place: z.number().nullable(),
  outDay: z.number().nullable(),
  stake: z.number(),
  payout: z.number(),
  pot: z.number(),
  winners: z.number(),
});
export type Result = z.infer<typeof result>;

const totals = z.object({ count: z.number(), lasted: z.number(), karma: z.number() });
export type Totals = z.infer<typeof totals>;

export const overview = z.object({
  karma: z.number(),
  locked: z.number(),
  tier,
  nickname: z.string().nullable(),
  season: z.object({ month: z.string(), endsOn: day, droppedFrom: tier.nullable() }),
  mine: z.array(card),
  finished: totals,
  results: z.array(result),
});
export type Overview = z.infer<typeof overview>;

export const history = z.object({ totals, rows: z.array(result) });
export type History = z.infer<typeof history>;

export const person = z.object({
  nickname: z.string().nullable(),
  tier,
  you: z.boolean(),
  organizer: z.boolean(),
  status: z.enum(['in', 'out']),
  outDay: z.number().nullable(),
  today,
});
export type Person = z.infer<typeof person>;

export const detail = card.extend({
  state: z.enum(['waiting', 'running', 'judging', 'ended', 'cancelled']),
  code: z.string(),
  organizer: z.boolean(),
  canCancel: z.boolean(),
  people: z.array(person),
  todayDate: day.nullable(),
  result: result.nullable(),
});
export type Detail = z.infer<typeof detail>;

export const invite = z.object({
  id: z.string(),
  name: z.string(),
  plan: z.unknown(),
  days,
  startsOn: day,
  stake: z.number(),
  size: z.number(),
  joined: z.number(),
  organizer: z.string().nullable(),
  tiers: z.array(tier),
  member: z.boolean(),
  problem: z.enum(['started', 'full', 'karma', 'cancelled']).nullable(),
  free: z.number(),
});
export type Invite = z.infer<typeof invite>;

export const nicknameCheck = z.object({
  free: z.boolean(),
  valid: z.boolean(),
  ideas: z.array(z.string()),
});
export type NicknameCheck = z.infer<typeof nicknameCheck>;

export const refusal = z.object({
  problem: z.enum([
    'started',
    'full',
    'karma',
    'cancelled',
    'nickname',
    'limit',
    'taken',
    'set',
    'busy',
  ]),
});
export type Refusal = z.infer<typeof refusal>['problem'];

export type NewArena = {
  name: string;
  plan: unknown;
  dailyTotal: boolean;
  days: number | null;
  startsOn: string;
  stake: number;
  size: number;
};

export const MIN_STAKE = 5;
export const MAX_STAKE = 100;
export const MAX_SIZE = 15;
export const TIERS: Record<Tier, number> = { bronze: 0, silver: 300, gold: 1000 };
