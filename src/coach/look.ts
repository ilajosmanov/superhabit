import { assign, fromPromise, setup } from 'xstate';
import { z } from 'zod';

import { call, Refused, thrown, whyCallFailed, type CallFailure } from '@/account/call';
import { sessionNow } from '@/account/store';
import { send } from '@/account/sync';
import { historySchema, type History } from './history';
import { monthSchema, type Month } from './month';
import { readReport, type Report } from './report';
import { today } from '@/lib/day';
import { warn } from '@/lib/log';

export type Look =
  | { kind: 'month'; month: Month }
  | { kind: 'few'; trained: number }
  | { kind: 'history'; history: History }
  | { kind: 'report'; report: Report }
  | { kind: 'locked' }
  | { kind: 'missing' };

const tooFew = z.object({ trainedDays: z.int().nonnegative() });

async function fetched(path: string) {
  const session = sessionNow();
  const json = await call(path);
  if (sessionNow() !== session) throw new Error(`${path} answered for an account no longer here`);
  return json;
}

function refusal(error: unknown): Look | null {
  if (!(error instanceof Refused)) return null;
  if (error.status === 402) return { kind: 'locked' };
  if (error.status === 404) return { kind: 'missing' };
  const few = error.status === 409 ? tooFew.safeParse(error.body) : null;
  return few?.success ? { kind: 'few', trained: few.data.trainedDays } : null;
}

const looked = (load: () => Promise<Look>) => async () => {
  try {
    return await load();
  } catch (error) {
    const known = refusal(error);
    if (known) return known;
    throw error;
  }
};

export const thisMonth = looked(async () => {
  await send();
  return {
    kind: 'month',
    month: monthSchema.parse(await fetched(`/coach/month?today=${today()}`)),
  };
});

export const allTime = looked(async () => ({
  kind: 'history',
  history: historySchema.parse(await fetched('/coach/history')),
}));

export const pastReview = (id: string) =>
  looked(async () => {
    const report = readReport(await fetched(`/coach/review/${encodeURIComponent(id)}`));
    if (!report) throw new Error(`review ${id} does not read as a report`);
    return { kind: 'report', report };
  });

type Load = () => Promise<Look>;
const loading = fromPromise<Look, Load>(({ input }) => input());

export const look = setup<
  { load: Load; look: Look | null; problem: CallFailure | null },
  { type: 'retry' } | { type: 'reload' },
  { loading: typeof loading; whyCallFailed: typeof whyCallFailed },
  {},
  {},
  {},
  never,
  string,
  { load: Load }
>({
  actors: { loading, whyCallFailed },
}).createMachine({
  id: 'look',
  context: ({ input }) => ({ load: input.load, look: null, problem: null }),
  initial: 'loading',
  states: {
    loading: {
      on: { reload: { target: 'loading', reenter: true } },
      invoke: {
        src: 'loading',
        input: ({ context }) => context.load,
        onDone: { target: 'shown', actions: assign({ look: ({ event }) => event.output }) },
        onError: {
          target: 'failing',
          actions: ({ event }) => warn('coach', 'look not loaded', event.error),
        },
      },
    },
    failing: {
      on: { reload: 'loading' },
      invoke: {
        src: 'whyCallFailed',
        input: thrown,
        onDone: { target: 'stuck', actions: assign({ problem: ({ event }) => event.output }) },
        onError: { target: 'stuck', actions: assign({ problem: 'failed' }) },
      },
    },
    stuck: { on: { retry: 'loading', reload: 'loading' } },
    shown: { on: { reload: 'loading' } },
  },
});
