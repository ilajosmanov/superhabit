import { fromPromise, setup } from 'xstate';

import { discardWorkout, saveOpenWorkout } from './store';

const save = fromPromise<void, string>(async ({ input }) => saveOpenWorkout(input));
const discard = fromPromise<void, string>(async ({ input }) => discardWorkout(input));

export const recovery = setup<
  { id: string },
  { type: 'save' } | { type: 'discard' },
  { save: typeof save; discard: typeof discard },
  {},
  {},
  {},
  never,
  string,
  { id: string }
>({ actors: { save, discard } }).createMachine({
  context: ({ input }) => input,
  initial: 'asking',
  states: {
    asking: { on: { save: 'saving', discard: 'discarding' } },
    saving: {
      invoke: {
        src: 'save',
        input: ({ context }) => context.id,
        onDone: 'done',
        onError: 'saveFailed',
      },
    },
    saveFailed: { on: { save: 'saving', discard: 'discarding' } },
    discarding: {
      invoke: {
        src: 'discard',
        input: ({ context }) => context.id,
        onDone: 'done',
        onError: 'discardFailed',
      },
    },
    discardFailed: { on: { save: 'saving', discard: 'discarding' } },
    done: { type: 'final' },
  },
});
