import { uuid } from 'expo';
import {
  and,
  assign,
  enqueueActions,
  fromPromise,
  not,
  or,
  setup,
  stateIn,
  stopChild,
  type ActorRef,
  type DoneActorEvent,
  type ErrorActorEvent,
  type Snapshot,
} from 'xstate';
import { z } from 'zod';

import { call, Refused, thrown, whyCallFailed, type CallFailure } from '@/account/call';
import { sessionNow } from '@/account/store';
import { send } from '@/account/sync';
import { draftFor } from './challenge';
import type { Entry } from './entry';
import { answerFor, followed, JobFailed, type Answer, type Followers } from './follow';
import { latestSchema, startedSchema, type Latest } from './job';
import { thisMonth, type Look } from './look';
import type { Month } from './month';
import type { Profile } from './profile';
import type { Report } from './report';
import { clearNews, kept, keepReport, keepStarted, type News } from './store';
import { toChallenge, type Draft } from '@/challenges/builder';
import { create } from '@/challenges/library';
import { today, type Day } from '@/lib/day';
import { warn } from '@/lib/log';

const REVIEW = '/coach/review';
const NEXT = '/coach/next';

export const FIRST_ANSWERS: Profile = { goal: 'stronger', daysAWeek: 3, minutes: 20, avoid: [] };

export const SLOW_AFTER = 30_000;

export type ReviewProblem = CallFailure | 'unwritten' | 'short' | 'tomorrow';
export type NextProblem = CallFailure | 'unbuilt' | 'tries' | 'lost';
export type Problem = ReviewProblem | NextProblem;

type Running = Latest['running'];
type JobKind = keyof Running;
export type Notice = JobKind | 'newer';
type Asks = { review: string | null; next: { job: string; review: number | undefined } | null };
const IDLE: Running = { review: null, next: null };

const reading = fromPromise<{ answer: Answer; running: Running }>(async () => {
  const session = sessionNow();
  const latest = latestSchema.parse(await call(REVIEW));
  const answer = answerFor(session, latest.report);
  if (answer === 'dropped') return { answer, running: IDLE };
  const same =
    typeof answer === 'object' && JSON.stringify(answer) === JSON.stringify(kept()?.report);
  return { answer: same ? 'same' : answer, running: latest.running };
});

const refused = (error: unknown, status: number) =>
  error instanceof Refused && error.status === status;

type Started = {
  followers: Followers;
  coach: ActorRef<Snapshot<unknown>, { type: 'following'; job: string }>;
  join: string | null;
  ask: string;
};

async function written(
  { followers, coach, join, ask }: Started,
  news: News,
  start: (job: string) => Promise<string>,
  signal: AbortSignal,
): Promise<Answer> {
  const session = sessionNow();
  const job = join ?? (await start(ask));
  if (!signal.aborted) coach.send({ type: 'following', job });
  return followed(followers, { job, news, session });
}

async function started(path: string, body: object, signal: AbortSignal) {
  signal.throwIfAborted();
  return startedSchema.parse(await call(path, { method: 'POST', body })).job;
}

const writing = fromPromise<Answer, Started>(({ input, signal }) =>
  written(
    input,
    'review',
    async (job) => {
      await send();
      return started(REVIEW, { job, today: today() }, signal);
    },
    signal,
  ),
);

const building = fromPromise<Answer, Started & { profile: Profile; review: number | undefined }>(
  ({ input, signal }) =>
    written(
      input,
      'plan',
      (job) => started(NEXT, { job, profile: input.profile, review: input.review }, signal),
      signal,
    ),
);

const monthly = fromPromise(() => thisMonth());

const tooFew = z.object({ trainedDays: z.int(), needed: z.int() });

function daysLeft(error: unknown): number | null {
  if (!(error instanceof Refused) || error.status !== 409) return null;
  const parsed = tooFew.safeParse(error.body);
  return parsed.success ? Math.max(1, parsed.data.needed - parsed.data.trainedDays) : null;
}

const newerReview = z.object({ newer: z.literal(true) });

const replaced = (error: unknown) =>
  error instanceof Refused && error.status === 409 && newerReview.safeParse(error.body).success;

const dailyLimit = z.object({ limit: z.literal('daily') });

const outOfTries = (error: unknown) =>
  error instanceof Refused && error.status === 429 && dailyLimit.safeParse(error.body).success;

type Done = { event: { output: Answer } };
type Read = { event: { output: { answer: Answer; running: Running } } };
type Failed = { event: { error: unknown } };
type Context = {
  answers: Profile | null;
  write: boolean;
  joining: string | null;
  asks: Asks;
  onScreen: number | undefined;
  month: Month | 'loading' | null;
  followers: Followers;
  slow: boolean;
  problem: Problem | null;
  left: number;
  entryFor: (report: Report | null) => Entry;
  ready: (notice: Notice) => void;
};

const got = ({ event }: Done) => typeof event.output === 'object';
const unplanned = ({ event }: Done) => typeof event.output === 'object' && !event.output.next;
const gotRead = ({ event }: Read) => typeof event.output.answer === 'object';
const remembered = ({ context }: { context: Context }) => context.answers !== null;
const fresh = ({ context, event }: Read & { context: Context }) =>
  typeof event.output.answer === 'object' && context.entryFor(event.output.answer).kind !== 'ready';
const overOldPlan = ({ context, event }: Read & { context: Context }) =>
  event.output.running.next !== null && !fresh({ context, event });
const keepRead = { type: 'keep', params: ({ event }: Read) => event.output.answer } as const;
const failed =
  (what: string) =>
  ({ event }: Failed) =>
    warn('coach', what, event.error);
const turnedDown = ({ event }: Failed) =>
  event.error instanceof JobFailed || refused(event.error, 400);
const forget = (kind: JobKind) => ({ type: 'forget', params: kind }) as const;
type Asked = { context: Context; event: { job: string } };
const askingReview = ({ context }: { context: Context }) => ({
  ...context.asks,
  review: context.asks.review ?? uuid.v4(),
});
const askingPlan = ({ context }: { context: Context }) => {
  const review = kept()?.report.id;
  const { next } = context.asks;
  return { ...context.asks, next: next?.review === review ? next : { job: uuid.v4(), review } };
};
const followingReview = ({ context, event }: Asked) => ({ ...context.asks, review: event.job });
const followingPlan = ({ context, event }: Asked) => ({
  ...context.asks,
  next: context.asks.next && { ...context.asks.next, job: event.job },
});

export const coach = setup<
  Context,
  | { type: 'write' }
  | { type: 'ask' }
  | { type: 'answer'; answers: Profile }
  | { type: 'build' }
  | { type: 'back' }
  | { type: 'retry' }
  | { type: 'following'; job: string }
  | DoneActorEvent<Look, 'month'>
  | ErrorActorEvent<unknown, 'month'>,
  {
    reading: typeof reading;
    writing: typeof writing;
    building: typeof building;
    whyCallFailed: typeof whyCallFailed;
    monthly: typeof monthly;
  },
  {},
  {
    keep: Answer;
    remember: undefined;
    ready: Notice;
    forget: JobKind;
    noteReview: undefined;
    loadMonth: undefined;
    forgetMonth: undefined;
  },
  {
    waiting: undefined;
    asking: undefined;
    joins: undefined;
    writes: undefined;
    reported: undefined;
    unseen: undefined;
  },
  never,
  string,
  Pick<Context, 'write' | 'entryFor' | 'ready' | 'followers'>
>({
  actors: { reading, writing, building, whyCallFailed, monthly },
  guards: {
    waiting: stateIn('#coach.open.waiting'),
    asking: stateIn('#coach.open.asking'),
    joins: or([stateIn('#coach.open.waiting'), stateIn('#coach.open.shown')]),
    writes: ({ context }) => context.write,
    reported: () => kept() !== null,
    unseen: ({ context }) => kept()?.report.id !== context.onScreen,
  },
  actions: {
    keep: (_, answer: Answer) => {
      if (typeof answer === 'object') keepReport(answer);
    },
    remember: assign({ answers: () => kept()?.profile ?? null }),
    ready: ({ context }, notice: Notice) => {
      clearNews();
      context.ready(notice);
    },
    forget: assign({ asks: ({ context }, kind: JobKind) => ({ ...context.asks, [kind]: null }) }),
    noteReview: assign({ onScreen: () => kept()?.report.id }),
    loadMonth: enqueueActions(({ context, enqueue }) => {
      if (context.month !== null) return;
      enqueue.spawnChild('monthly', { id: 'month' });
      enqueue.assign({ month: 'loading' });
    }),
    forgetMonth: enqueueActions(({ enqueue }) => {
      enqueue.stopChild('month');
      enqueue.assign({ month: null });
    }),
  },
}).createMachine({
  id: 'coach',
  context: ({ input }) => {
    const report = kept()?.report ?? null;
    return {
      answers: kept()?.profile ?? null,
      write: input.write && input.entryFor(report).kind === 'ready',
      joining: null,
      asks: { review: null, next: null },
      onScreen: undefined,
      month: null,
      followers: input.followers,
      slow: false,
      problem: null,
      left: 0,
      entryFor: input.entryFor,
      ready: input.ready,
    };
  },
  entry: clearNews,
  on: {
    'xstate.done.actor.month': {
      actions: [
        stopChild('month'),
        assign({
          month: ({ event }) => (event.output.kind === 'month' ? event.output.month : null),
        }),
      ],
    },
    'xstate.error.actor.month': {
      actions: [stopChild('month'), assign({ month: null }), failed('month not read')],
    },
  },
  initial: 'open',
  states: {
    open: {
      invoke: {
        src: 'reading',
        onDone: [
          {
            guard: and(['joins', ({ event }) => event.output.running.review !== null]),
            target: 'writing',
            actions: [keepRead, assign({ joining: ({ event }) => event.output.running.review })],
          },
          { guard: and(['waiting', 'writes', overOldPlan]), target: 'writing', actions: keepRead },
          {
            guard: and(['joins', ({ event }) => event.output.running.next !== null]),
            target: 'building',
            actions: [keepRead, assign({ joining: ({ event }) => event.output.running.next })],
          },
          { guard: and([fresh, not('asking')]), target: '.shown', actions: keepRead },
          { guard: and(['waiting', 'writes', gotRead]), target: 'writing', actions: keepRead },
          { guard: and(['waiting', gotRead]), target: '.shown', actions: keepRead },
          { guard: gotRead, actions: keepRead },
          {
            guard: and(['waiting', ({ event }) => event.output.answer === 'dropped']),
            target: '.start',
          },
          { guard: and(['waiting', 'writes']), target: 'writing' },
          { guard: 'waiting', target: '.start' },
        ],
        onError: [
          {
            guard: and(['waiting', ({ event }) => refused(event.error, 402)]),
            target: 'locked',
          },
          { guard: 'waiting', target: 'failing', actions: failed('latest review not read') },
          { actions: ({ event }) => warn('coach', 'latest review not read', event.error) },
        ],
      },
      initial: 'opening',
      states: {
        opening: {
          always: [
            { guard: ({ context }) => context.write, target: 'waiting', actions: 'loadMonth' },
            { guard: 'reported', target: 'shown' },
            { target: 'waiting' },
          ],
        },
        waiting: {},
        start: {
          on: {
            back: { guard: 'reported', target: 'shown' },
          },
        },
        shown: {
          entry: assign({ problem: null }),
          on: {
            ask: { target: 'asking', actions: 'noteReview' },
          },
        },
        asking: {
          on: {
            answer: {
              actions: [
                assign({ answers: ({ event }) => event.answers, problem: null }),
                forget('next'),
              ],
            },
            build: [
              { guard: 'unseen', target: 'shown', actions: { type: 'ready', params: 'newer' } },
              { target: '#coach.building', actions: assign({ problem: null }) },
            ],
            back: 'shown',
          },
        },
      },
      on: { write: { target: 'writing', actions: assign({ problem: null }) } },
    },
    failing: {
      invoke: {
        src: 'whyCallFailed',
        input: thrown,
        onDone: { target: 'stuck', actions: assign({ problem: ({ event }) => event.output }) },
        onError: { target: 'stuck', actions: assign({ problem: 'failed' }) },
      },
    },
    stuck: {
      on: { retry: { target: 'open', actions: assign({ problem: null }) } },
    },
    writing: {
      after: { [SLOW_AFTER]: { actions: assign({ slow: true }) } },
      entry: ['loadMonth', assign({ asks: askingReview })],
      exit: ['forgetMonth', assign({ joining: null, slow: false })],
      on: { following: { actions: assign({ asks: followingReview }) } },
      invoke: {
        src: 'writing',
        input: ({ context, self }) => ({
          followers: context.followers,
          coach: self,
          join: context.joining,
          ask: context.asks.review ?? uuid.v4(),
        }),
        onDone: [
          {
            guard: and([unplanned, remembered]),
            target: 'building',
            actions: [forget('review'), { type: 'ready', params: 'review' }],
          },
          {
            guard: got,
            target: 'open.shown',
            actions: [forget('review'), 'remember', { type: 'ready', params: 'review' }],
          },
          {
            guard: ({ event }) => event.output === 'dropped',
            target: 'open.start',
            actions: forget('review'),
          },
          {
            target: 'open.start',
            actions: [forget('review'), assign({ problem: 'unwritten' })],
          },
        ],
        onError: [
          { guard: ({ event }) => refused(event.error, 402), target: 'locked' },
          {
            guard: ({ event }) => daysLeft(event.error) !== null,
            target: 'open.start',
            actions: [
              forget('review'),
              assign({ problem: 'short', left: ({ event }) => daysLeft(event.error) ?? 1 }),
            ],
          },
          {
            guard: ({ event }) => outOfTries(event.error),
            target: 'open.start',
            actions: [forget('review'), assign({ problem: 'tomorrow' })],
          },
          {
            guard: turnedDown,
            target: 'unwritten',
            actions: [forget('review'), failed('review not written')],
          },
          { target: 'unwritten', actions: failed('review not written') },
        ],
      },
    },
    unwritten: {
      invoke: {
        src: 'whyCallFailed',
        input: thrown,
        onDone: { target: 'open.start', actions: assign({ problem: ({ event }) => event.output }) },
        onError: { target: 'open.start', actions: assign({ problem: 'failed' }) },
      },
    },
    building: {
      after: { [SLOW_AFTER]: { actions: assign({ slow: true }) } },
      entry: [assign({ asks: askingPlan }), 'noteReview'],
      exit: assign({ joining: null, slow: false }),
      on: { following: { actions: assign({ asks: followingPlan }) } },
      invoke: {
        src: 'building',
        input: ({ context, self }) => ({
          profile: context.answers ?? FIRST_ANSWERS,
          followers: context.followers,
          coach: self,
          join: context.joining,
          ask: context.asks.next?.job ?? uuid.v4(),
          review: context.asks.next?.review,
        }),
        onDone: [
          {
            guard: got,
            target: 'open.shown',
            actions: [forget('next'), 'remember', { type: 'ready', params: 'next' }],
          },
          {
            guard: ({ event }) => event.output === 'dropped',
            target: 'open.asking',
            actions: forget('next'),
          },
          { target: 'open.asking', actions: [forget('next'), assign({ problem: 'unbuilt' })] },
        ],
        onError: [
          { guard: ({ event }) => refused(event.error, 402), target: 'locked' },
          {
            guard: ({ event }) => replaced(event.error),
            target: 'open.shown',
            actions: [forget('next'), { type: 'ready', params: 'newer' }],
          },
          {
            guard: ({ event }) => refused(event.error, 409),
            target: 'open.asking',
            actions: [forget('next'), assign({ problem: 'lost' })],
          },
          {
            guard: ({ event }) => outOfTries(event.error),
            target: 'open.asking',
            actions: [forget('next'), assign({ problem: 'tries' })],
          },
          {
            guard: turnedDown,
            target: 'unbuilt',
            actions: [forget('next'), failed('next challenge not built')],
          },
          { target: 'unbuilt', actions: failed('next challenge not built') },
        ],
      },
    },
    unbuilt: {
      invoke: {
        src: 'whyCallFailed',
        input: thrown,
        onDone: {
          target: 'open.asking',
          actions: assign({ problem: ({ event }) => event.output }),
        },
        onError: { target: 'open.asking', actions: assign({ problem: 'failed' }) },
      },
    },
    locked: { type: 'final' },
  },
});

export const draftOf = (report: Report, suggestion: number, start: Day): Draft | null => {
  const { next } = report;
  const picked = next?.suggestions[suggestion];
  return next && picked
    ? draftFor(
        picked,
        { daysAWeek: next.profile.daysAWeek, trainedByWeekday: report.month.trainedByWeekday },
        start,
      )
    : null;
};

export function startDraft(suggestion: number, draft: Draft, start?: Day): string | null {
  const made = create(toChallenge(draft), 'coach', start);
  if (made) keepStarted(suggestion, made);
  return made;
}

export function addPicked(report: Report, picked: readonly number[], start: Day) {
  let added = 0;
  for (const suggestion of picked) {
    if (kept()?.started[suggestion]) continue;
    const draft = draftOf(report, suggestion, start);
    if (!draft || !startDraft(suggestion, draft)) return { added, failed: true };
    added += 1;
  }
  return { added, failed: false };
}
