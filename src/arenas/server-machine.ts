import { AppState } from 'react-native';
import { assign, fromCallback, fromPromise, setup } from 'xstate';

import { Refused, thrown, whyCallFailed, type CallFailure } from '@/account/call';
import { refusal, type Refusal } from './contract';

export type ScreenEvents = (event: 'focus' | 'blur', listener: () => void) => () => void;

const opened = fromCallback<{ type: 'opened' }, ScreenEvents>(({ sendBack, input: screen }) => {
  let inFront = false;
  const unfocus = screen('focus', () => {
    if (inFront) return;
    inFront = true;
    sendBack({ type: 'opened' });
  });
  const unblur = screen('blur', () => (inFront = false));
  const foreground = AppState.addEventListener('change', (state) => {
    if (state === 'active' && inFront) sendBack({ type: 'opened' });
  });
  return () => {
    unfocus();
    unblur();
    foreground.remove();
  };
});

export const refusedFor = (error: unknown): Refusal | null =>
  error instanceof Refused && error.status === 409
    ? (refusal.safeParse(error.body).data?.problem ?? null)
    : null;

export type Act<Data, Command> = (
  key: string,
  command: Command,
  data: Data,
) => Promise<{ data: Data; done: boolean }>;

type Input<Data> = {
  key: string;
  screen: ScreenEvents;
  onDone?: (data: Data) => void;
};

type Context<Data, Command> = Input<Data> & {
  data: Data | null;
  problem: CallFailure | null;
  refused: Refusal | null;
  failed: CallFailure | null;
  pulled: boolean;
  command: Command | null;
};

export function serverScreen<Data, Command = never>(
  name: string,
  load: (key: string) => Promise<Data>,
  act?: Act<Data, Command>,
) {
  const loading = fromPromise<Data, string>(({ input }) => load(input));
  const acting = fromPromise<{ data: Data; done: boolean }, Context<Data, Command>>(({ input }) => {
    const { command, data } = input;
    if (!act || command === null || data === null) throw new Error(`${name}: nothing to do`);
    return act(input.key, command, data);
  });
  const warn = ({ event }: { event: { type: string } }) =>
    console.warn(`[${name}]`, thrown({ event }));
  return setup<
    Context<Data, Command>,
    { type: 'retry' } | { type: 'opened' } | { type: 'act'; command: Command } | { type: 'clear' },
    {
      loading: typeof loading;
      acting: typeof acting;
      whyCallFailed: typeof whyCallFailed;
      opened: typeof opened;
    },
    {},
    {},
    {},
    never,
    string,
    Input<Data>
  >({ actors: { loading, acting, whyCallFailed, opened } }).createMachine({
    context: ({ input }) => ({
      ...input,
      data: null,
      problem: null,
      refused: null,
      failed: null,
      pulled: false,
      command: null,
    }),
    invoke: {
      src: 'opened',
      input: ({ context }: { context: Context<Data, Command> }) => context.screen,
    },
    initial: 'loading',
    on: { clear: { actions: assign({ refused: null, failed: null }) } },
    states: {
      loading: {
        on: { retry: { actions: assign({ pulled: true }) } },
        invoke: {
          src: 'loading',
          input: ({ context }) => context.key,
          onDone: {
            target: 'shown',
            actions: assign({
              data: ({ event }) => event.output,
              problem: null,
              refused: ({ context }) => (context.refused === 'nickname' ? 'nickname' : null),
            }),
          },
          onError: { target: 'failing', actions: warn },
        },
      },
      failing: {
        invoke: {
          src: 'whyCallFailed',
          input: thrown,
          onDone: { target: 'shown', actions: assign({ problem: ({ event }) => event.output }) },
          onError: { target: 'shown', actions: assign({ problem: 'failed' }) },
        },
      },
      shown: {
        entry: assign({ pulled: false }),
        on: {
          retry: { target: 'loading', actions: assign({ pulled: true }) },
          opened: 'loading',
          act: {
            guard: ({ context }) => context.data !== null && act !== undefined,
            target: 'acting',
            actions: assign({
              command: ({ event }) => event.command,
              refused: null,
              failed: null,
            }),
          },
        },
      },
      acting: {
        invoke: {
          src: 'acting',
          input: ({ context }) => context,
          onDone: [
            {
              guard: ({ event }) => event.output.done,
              target: 'done',
              actions: assign({ data: ({ event }) => event.output.data }),
            },
            { target: 'shown', actions: assign({ data: ({ event }) => event.output.data }) },
          ],
          onError: [
            {
              guard: ({ event }) => refusedFor(event.error) !== null,
              target: 'shown',
              actions: assign({ refused: ({ event }) => refusedFor(event.error) }),
            },
            { target: 'unsent', actions: warn },
          ],
        },
      },
      unsent: {
        invoke: {
          src: 'whyCallFailed',
          input: thrown,
          onDone: { target: 'shown', actions: assign({ failed: ({ event }) => event.output }) },
          onError: { target: 'shown', actions: assign({ failed: 'failed' }) },
        },
      },
      done: {
        entry: ({ context }) => {
          if (context.data !== null) context.onDone?.(context.data);
        },
      },
    },
  });
}
