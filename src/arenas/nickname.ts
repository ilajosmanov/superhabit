import { assign, fromPromise, setup } from 'xstate';

import { thrown, whyCallFailed, type CallFailure } from '@/account/call';
import type { NicknameCheck } from './contract';
import { checkNickname, setNickname } from './server';
import { refusedFor } from './server-machine';
import { nicknameShape } from './nickname-shape';

const checking = fromPromise<NicknameCheck, string>(({ input }) => checkNickname(input));
const saving = fromPromise<unknown, string>(({ input }) => setNickname(input));

export const nickname = setup<
  {
    name: string;
    check: NicknameCheck | null;
    failed: CallFailure | null;
    onDone: (name: string) => void;
  },
  { type: 'type'; name: string } | { type: 'next' } | { type: 'change' } | { type: 'save' },
  { checking: typeof checking; saving: typeof saving; whyCallFailed: typeof whyCallFailed },
  {},
  {},
  {},
  never,
  string,
  { onDone: (name: string) => void }
>({ actors: { checking, saving, whyCallFailed } }).createMachine({
  context: ({ input }) => ({ name: '', check: null, failed: null, onDone: input.onDone }),
  initial: 'editing',
  on: {
    type: {
      target: '.waiting',
      actions: assign({ name: ({ event }) => event.name, check: null, failed: null }),
    },
  },
  states: {
    editing: {
      on: {
        next: {
          guard: ({ context }) => context.check?.free === true && context.check.valid,
          target: 'confirming',
        },
      },
    },
    waiting: {
      always: { guard: ({ context }) => nicknameShape(context.name) !== null, target: 'editing' },
      after: { 400: 'checking' },
    },
    checking: {
      invoke: {
        src: 'checking',
        input: ({ context }) => context.name,
        onDone: { target: 'editing', actions: assign({ check: ({ event }) => event.output }) },
        onError: { target: 'failing' },
      },
    },
    confirming: {
      on: { change: 'editing', save: 'saving' },
    },
    saving: {
      invoke: {
        src: 'saving',
        input: ({ context }) => context.name,
        onDone: 'done',
        onError: [
          { guard: ({ event }) => refusedFor(event.error) === 'set', target: 'done' },
          {
            guard: ({ event }) => refusedFor(event.error) === 'taken',
            target: 'checking',
          },
          { target: 'failing' },
        ],
      },
    },
    failing: {
      invoke: {
        src: 'whyCallFailed',
        input: thrown,
        onDone: { target: 'editing', actions: assign({ failed: ({ event }) => event.output }) },
        onError: { target: 'editing', actions: assign({ failed: 'failed' }) },
      },
    },
    done: {
      entry: ({ context }) => context.onDone(context.name),
    },
  },
});
