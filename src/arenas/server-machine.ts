import { addNetworkStateListener } from 'expo-network';
import { assign, fromCallback, fromPromise, setup } from 'xstate';

import { Refused, thrown, whyCallFailed, type CallFailure } from '@/account/call';
import { everyMinute } from '@/components/today';
import { today } from '@/lib/day';
import { refusal, type Refusal } from './contract';
import { warn } from '@/lib/log';

export type ScreenEvents = {
  addListener: (event: 'focus' | 'blur', listener: () => void) => () => void;
  isFocused: () => boolean;
};

const opened = fromCallback<
  { type: 'opened' } | { type: 'stale' } | { type: 'offline' },
  ScreenEvents
>(({ sendBack, input: screen }) => {
  let inFront = false;
  const unfocus = screen.addListener('focus', () => {
    if (inFront) return;
    inFront = true;
    sendBack({ type: 'opened' });
  });
  const unblur = screen.addListener('blur', () => (inFront = false));
  let day = today();
  const ticking = everyMinute((_, fresh) => {
    if (inFront && (fresh || today() !== day)) sendBack({ type: 'stale' });
    day = today();
  });
  let away = false;
  const network = addNetworkStateListener(({ isInternetReachable }) => {
    if (isInternetReachable === false) {
      away = true;
      sendBack({ type: 'offline' });
    } else if (isInternetReachable && away) {
      away = false;
      if (inFront) sendBack({ type: 'stale' });
    }
  });
  inFront = screen.isFocused();
  return () => {
    unfocus();
    unblur();
    ticking();
    network.remove();
  };
});

export const refusedFor = (error: unknown): Refusal | null =>
  error instanceof Refused ? (refusal.safeParse(error.body).data ?? null) : null;

const isGone = (error: unknown) => refusedFor(error)?.problem === 'gone';

export type Act<Data, Command> = (
  key: string,
  command: Command,
  data: Data,
) => Promise<{ data: Data; done: boolean }>;

type Input<Data> = {
  key: string;
  screen: ScreenEvents;
  onDone?: (data: Data) => void;
  onGone?: () => void;
};

type Context<Data, Command> = Input<Data> & {
  data: Data | null;
  problem: CallFailure | null;
  refused: Refusal | null;
  failed: CallFailure | null;
  pulled: boolean;
  stale: boolean;
  fresh: boolean;
  command: Command | null;
};

export function serverScreen<Data, Command = never>(
  name: string,
  load: (key: string, shown: Data | null) => Promise<Data>,
  act?: Act<Data, Command>,
  saved: (key: string, shown: Data | null) => Data | null = () => null,
) {
  const loading = fromPromise<Data, Context<Data, Command>>(({ input }) =>
    load(input.key, input.data),
  );
  const acting = fromPromise<{ data: Data; done: boolean }, Context<Data, Command>>(({ input }) => {
    const { command, data } = input;
    if (!act || command === null || data === null) throw new Error(`${name}: nothing to do`);
    return act(input.key, command, data);
  });
  const failed =
    (what: string) =>
    ({ event }: { event: { type: string } }) =>
      warn(name, what, thrown({ event }));
  return setup<
    Context<Data, Command>,
    | { type: 'retry' }
    | { type: 'opened' }
    | { type: 'stale' }
    | { type: 'offline' }
    | { type: 'act'; command: Command }
    | { type: 'clear' },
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
    id: 'screen',
    context: ({ input }) => ({
      ...input,
      data: saved(input.key, null),
      problem: null,
      refused: null,
      failed: null,
      pulled: false,
      stale: false,
      fresh: false,
      command: null,
    }),
    invoke: {
      src: 'opened',
      input: ({ context }: { context: Context<Data, Command> }) => context.screen,
    },
    initial: 'loading',
    on: {
      clear: { actions: assign({ refused: null, failed: null }) },
      stale: { actions: assign({ stale: true }) },
      offline: { actions: assign({ fresh: false }) },
    },
    states: {
      loading: {
        entry: assign({ stale: false }),
        on: {
          retry: { actions: assign({ pulled: true }) },
        },
        invoke: {
          src: 'loading',
          input: ({ context }) => context,
          onDone: {
            target: 'shown',
            actions: assign({
              data: ({ event }) => event.output,
              problem: null,
              failed: null,
              fresh: true,
            }),
          },
          onError: [
            {
              guard: ({ context, event }) => isGone(event.error) && !!context.onGone,
              target: 'gone',
            },
            {
              guard: ({ event }) => refusedFor(event.error) !== null,
              target: 'shown',
              actions: assign({
                refused: ({ event }) => refusedFor(event.error),
                problem: null,
                fresh: false,
              }),
            },
            { target: 'failing', actions: [failed('not loaded'), assign({ fresh: false })] },
          ],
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
        always: {
          guard: ({ context }) => context.stale,
          target: 'loading',
          actions: assign({ refused: null }),
        },
        on: {
          retry: { target: 'loading', actions: assign({ pulled: true, refused: null }) },
          opened: {
            target: 'loading',
            actions: assign({
              refused: null,
              data: ({ context }) => saved(context.key, context.data) ?? context.data,
            }),
          },
          stale: { target: 'loading', actions: assign({ refused: null }) },
          offline: { target: '.readOnly', actions: assign({ fresh: false }) },
        },
        initial: 'checking',
        states: {
          checking: {
            always: [
              { guard: ({ context }) => context.fresh && act !== undefined, target: 'live' },
              { target: 'readOnly' },
            ],
          },
          live: {
            tags: 'live',
            on: {
              act: {
                guard: ({ context }) => context.data !== null,
                target: '#screen.acting',
                actions: assign({
                  command: ({ event }) => event.command,
                  refused: null,
                  failed: null,
                }),
              },
            },
          },
          readOnly: {},
        },
      },
      acting: {
        tags: 'busy',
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
              guard: ({ context, event }) => isGone(event.error) && !!context.onGone,
              target: 'gone',
            },
            {
              guard: ({ event }) => refusedFor(event.error) !== null,
              target: 'loading',
              actions: assign({ refused: ({ event }) => refusedFor(event.error) }),
            },
            { target: 'unsent', actions: failed('not sent') },
          ],
        },
      },
      unsent: {
        tags: 'busy',
        invoke: {
          src: 'whyCallFailed',
          input: thrown,
          onDone: {
            target: 'shown',
            actions: assign({
              failed: ({ event }) => event.output,
              fresh: ({ context, event }) => context.fresh && event.output !== 'offline',
            }),
          },
          onError: { target: 'shown', actions: assign({ failed: 'failed' }) },
        },
      },
      done: {
        tags: 'busy',
        entry: ({ context }) => {
          if (context.data !== null) context.onDone?.(context.data);
        },
      },
      gone: { entry: ({ context }) => context.onGone?.() },
    },
  });
}
