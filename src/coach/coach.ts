import { and, assign, fromPromise, not, setup, stateIn } from 'xstate';
import { z } from 'zod';

import { call, Refused, thrown, whyCallFailed, type CallFailure } from '@/account/call';
import { sessionNow } from '@/account/store';
import { send } from '@/account/sync';
import { draftFor } from './challenge';
import type { Entry } from './entry';
import type { Profile } from './profile';
import { readReport, WRITING_TIMEOUT, type Report } from './report';
import { kept, keepReport, keepStarted } from './store';
import { toChallenge, type Draft } from '@/challenges/builder';
import { create } from '@/challenges/library';
import { today, type Day } from '@/lib/day';

const REVIEW = '/coach/review';
const NEXT = '/coach/next';

export const FIRST_ANSWERS: Profile = { goal: 'stronger', daysAWeek: 3, minutes: 20, avoid: [] };

export type ReviewProblem = CallFailure | 'unwritten' | 'short' | 'tomorrow';
export type NextProblem = CallFailure | 'unbuilt' | 'tries' | 'lost';
export type Problem = ReviewProblem | NextProblem;

type Answer = Report | 'same' | 'none' | 'dropped';

function answerFor(session: string, json: unknown): Answer {
  const report = readReport(json);
  if (sessionNow() !== session) return 'dropped';
  return report ?? 'none';
}

const reading = fromPromise<Answer>(async () => {
  const session = sessionNow();
  const answer = answerFor(session, await call(REVIEW));
  return typeof answer === 'object' && JSON.stringify(answer) === JSON.stringify(kept()?.report)
    ? 'same'
    : answer;
});

async function written(path: string, body: object): Promise<Answer> {
  const session = sessionNow();
  const answer = answerFor(
    session,
    await call(path, { method: 'POST', body, timeout: WRITING_TIMEOUT }),
  );
  if (typeof answer === 'object') keepReport(answer);
  return answer;
}

const writing = fromPromise<Answer>(async () => {
  await send();
  return written(REVIEW, { today: today() });
});

const building = fromPromise<Answer, Profile>(({ input: profile }) => written(NEXT, { profile }));

const refused = (error: unknown, status: number) =>
  error instanceof Refused && error.status === status;

const tooFew = z.object({ trainedDays: z.int(), needed: z.int() });

function daysLeft(error: unknown): number | null {
  if (!(error instanceof Refused) || error.status !== 409) return null;
  const parsed = tooFew.safeParse(error.body);
  return parsed.success ? Math.max(1, parsed.data.needed - parsed.data.trainedDays) : null;
}

const dailyLimit = z.object({ limit: z.literal('daily') });

const outOfTries = (error: unknown) =>
  error instanceof Refused && error.status === 429 && dailyLimit.safeParse(error.body).success;

type Done = { event: { output: Answer } };
type Failed = { event: { error: unknown } };
type Context = {
  answers: Profile | null;
  write: boolean;
  problem: Problem | null;
  left: number;
  entryFor: (report: Report | null) => Entry;
};

const got = ({ event }: Done) => typeof event.output === 'object';
const remembered = ({ context }: { context: Context }) => context.answers !== null;
const fresh = ({ context, event }: Done & { context: Context }) =>
  typeof event.output === 'object' && context.entryFor(event.output).kind !== 'ready';
const warn = ({ event }: Failed) => console.warn('[coach]', event.error);

export const coach = setup<
  Context,
  | { type: 'write' }
  | { type: 'ask' }
  | { type: 'answer'; answers: Profile }
  | { type: 'build' }
  | { type: 'back' }
  | { type: 'retry' },
  {
    reading: typeof reading;
    writing: typeof writing;
    building: typeof building;
    whyCallFailed: typeof whyCallFailed;
  },
  {},
  { keep: Answer },
  { waiting: undefined; asking: undefined; writes: undefined; reported: undefined },
  never,
  string,
  { write: boolean; entryFor: (report: Report | null) => Entry }
>({
  actors: { reading, writing, building, whyCallFailed },
  guards: {
    waiting: stateIn('#coach.open.waiting'),
    asking: stateIn('#coach.open.asking'),
    writes: ({ context }) => context.write,
    reported: () => kept() !== null,
  },
  actions: {
    keep: (_, answer: Answer) => {
      if (typeof answer === 'object') keepReport(answer);
    },
  },
}).createMachine({
  id: 'coach',
  context: ({ input }) => {
    const report = kept()?.report ?? null;
    return {
      answers: kept()?.profile ?? null,
      write: input.write && input.entryFor(report).kind === 'ready',
      problem: null,
      left: 0,
      entryFor: input.entryFor,
    };
  },
  initial: 'open',
  states: {
    open: {
      invoke: {
        src: 'reading',
        onDone: [
          {
            guard: and([fresh, not('asking')]),
            target: '.shown',
            actions: { type: 'keep', params: ({ event }) => event.output },
          },
          {
            guard: and(['waiting', 'writes', got]),
            target: 'writing',
            actions: { type: 'keep', params: ({ event }) => event.output },
          },
          {
            guard: and(['waiting', got]),
            target: '.shown',
            actions: { type: 'keep', params: ({ event }) => event.output },
          },
          { guard: got, actions: { type: 'keep', params: ({ event }) => event.output } },
          { guard: and(['waiting', ({ event }) => event.output === 'dropped']), target: '.start' },
          { guard: and(['waiting', 'writes']), target: 'writing' },
          { guard: 'waiting', target: '.start' },
        ],
        onError: [
          {
            guard: and(['waiting', ({ event }) => refused(event.error, 402)]),
            target: 'locked',
          },
          { guard: 'waiting', target: 'failing', actions: warn },
          { actions: ({ event }) => console.warn('[coach] latest review not read', event.error) },
        ],
      },
      initial: 'opening',
      states: {
        opening: {
          always: [
            { guard: ({ context }) => context.write, target: 'waiting' },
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
            ask: 'asking',
          },
        },
        asking: {
          on: {
            answer: { actions: assign({ answers: ({ event }) => event.answers, problem: null }) },
            build: { target: '#coach.building', actions: assign({ problem: null }) },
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
      invoke: {
        src: 'writing',
        onDone: [
          { guard: and([got, remembered]), target: 'building' },
          { guard: got, target: 'open.shown' },
          { guard: ({ event }) => event.output === 'dropped', target: 'open.start' },
          { target: 'open.start', actions: assign({ problem: 'unwritten' }) },
        ],
        onError: [
          { guard: ({ event }) => refused(event.error, 402), target: 'locked' },
          {
            guard: ({ event }) => daysLeft(event.error) !== null,
            target: 'open.start',
            actions: assign({ problem: 'short', left: ({ event }) => daysLeft(event.error) ?? 1 }),
          },
          {
            guard: ({ event }) => outOfTries(event.error),
            target: 'open.start',
            actions: assign({ problem: 'tomorrow' }),
          },
          { target: 'unwritten', actions: warn },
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
      invoke: {
        src: 'building',
        input: ({ context }) => context.answers ?? FIRST_ANSWERS,
        onDone: [
          { guard: got, target: 'open.shown' },
          { guard: ({ event }) => event.output === 'dropped', target: 'open.asking' },
          { target: 'open.asking', actions: assign({ problem: 'unbuilt' }) },
        ],
        onError: [
          { guard: ({ event }) => refused(event.error, 402), target: 'locked' },
          {
            guard: ({ event }) => refused(event.error, 409),
            target: 'open.asking',
            actions: assign({ problem: 'lost' }),
          },
          {
            guard: ({ event }) => outOfTries(event.error),
            target: 'open.asking',
            actions: assign({ problem: 'tries' }),
          },
          { target: 'unbuilt', actions: warn },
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

export function startDraft(suggestion: number, draft: Draft): string | null {
  const made = create(toChallenge(draft), 'coach');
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
