import { assign, fromPromise, setup, type SnapshotFrom } from 'xstate';

import { call, thrown, whyCallFailed, type CallFailure } from './call';
import { setAds } from './ads';
import { setSharing, shares } from './consent';
import { SessionGone } from './server';
import { askSession, signOut } from './session';
import { withdrawalQueued, type ConsentKind } from './store';
import { account, LOCAL_ID } from '@/storage/account';
import type { Sharing } from '@/storage/consent';
import { warn } from '@/lib/log';

type Change = { kind: ConsentKind; on: boolean };

const sharing = fromPromise<void, Change>(({ input }) =>
  input.kind === 'traces' ? setSharing(input.on) : setAds(input.on),
);

const removes = () => {
  const kept = account();
  return kept?.signedOut === true && !kept.anonymous;
};

const deleting = fromPromise<'deleted' | 'notYours', boolean>(async ({ input: removing }) => {
  const kept = account();
  if (kept?.id === LOCAL_ID) return 'deleted';
  if (removing) return removes() ? 'deleted' : 'notYours';
  const answer = await askSession();
  if (!answer) throw new Error('session check: no answer');
  if (answer.error)
    throw new Error(`session check: ${answer.error.status} ${answer.error.message ?? ''}`);
  if (answer.data && answer.data.user.id !== kept?.id) return 'notYours';
  await call('/account', { method: 'DELETE' }).catch((error: unknown) => {
    if (!(error instanceof SessionGone && account()?.anonymous)) throw error;
  });
  return 'deleted';
});

export const me = setup<
  {
    change: Change;
    error: CallFailure | null;
    removing: boolean;
    unsentNo: boolean;
  },
  | ({ type: 'share' } & Change)
  | { type: 'agree' }
  | { type: 'cancel' }
  | { type: 'askDelete' }
  | { type: 'delete' }
  | { type: 'askSignOut' }
  | { type: 'signOut' },
  {
    sharing: typeof sharing;
    deleting: typeof deleting;
    signOut: typeof signOut;
    whyCallFailed: typeof whyCallFailed;
  },
  {},
  { deleted: undefined; forget: undefined }
>({
  actors: { sharing, deleting, signOut, whyCallFailed },
  actions: {
    deleted: () => {},
    forget: assign({ error: null }),
  },
}).createMachine({
  id: 'me',
  context: {
    change: { kind: 'traces', on: false },
    error: null,
    removing: false,
    unsentNo: false,
  },
  initial: 'idle',
  states: {
    idle: {
      on: {
        share: [
          {
            guard: ({ event }) => event.on,
            target: 'confirming',
            actions: assign({
              change: ({ event }) => ({ kind: event.kind, on: true }),
              error: null,
            }),
          },
          {
            target: 'sharing',
            actions: assign({
              change: ({ event }) => ({ kind: event.kind, on: false }),
              error: null,
            }),
          },
        ],
        askDelete: 'deleting',
        askSignOut: 'signingOut',
      },
    },
    confirming: {
      on: {
        agree: 'sharing',
        cancel: 'idle',
      },
    },
    sharing: {
      invoke: {
        src: 'sharing',
        input: ({ context }) => context.change,
        onDone: 'idle',
        onError: {
          target: 'sharingFailed',
          actions: ({ event }) => warn('consent', 'sharing not changed', event.error),
        },
      },
    },
    sharingFailed: {
      invoke: {
        src: 'whyCallFailed',
        input: thrown,
        onDone: { target: 'idle', actions: assign({ error: ({ event }) => event.output }) },
        onError: { target: 'idle', actions: assign({ error: 'failed' }) },
      },
    },
    signingOut: {
      entry: 'forget',
      exit: 'forget',
      initial: 'asking',
      states: {
        asking: { on: { signOut: 'sending', cancel: '#me.idle' } },
        sending: {
          invoke: {
            src: 'signOut',
            onDone: '#me.idle',
            onError: {
              target: 'asking',
              actions: [
                assign({ error: 'failed' }),
                ({ event }) => warn('account', 'sign-out failed', event.error),
              ],
            },
          },
        },
      },
    },
    deleting: {
      entry: ['forget', assign({ removing: removes, unsentNo: () => withdrawalQueued('traces') })],
      exit: 'forget',
      initial: 'asking',
      states: {
        asking: { on: { delete: 'sending', cancel: '#me.idle' } },
        sending: {
          invoke: {
            src: 'deleting',
            input: ({ context }) => context.removing,
            onDone: [
              {
                guard: ({ event }) => event.output === 'deleted',
                target: '#me.deleted',
                actions: 'deleted',
              },
              { target: '#me.idle' },
            ],
            onError: {
              target: 'failing',
              actions: ({ event }) => warn('account', 'delete failed', event.error),
            },
          },
        },
        failing: {
          invoke: {
            src: 'whyCallFailed',
            input: thrown,
            onDone: { target: 'asking', actions: assign({ error: ({ event }) => event.output }) },
            onError: { target: 'asking', actions: assign({ error: 'failed' }) },
          },
        },
      },
    },
    deleted: { type: 'final' },
  },
});

export const sharingShown = (state: SnapshotFrom<typeof me>, kept: Sharing | null) =>
  state.matches('sharing') && state.context.change.kind === 'traces'
    ? state.context.change.on
    : shares(kept);

export const adsShown = (state: SnapshotFrom<typeof me>, kept: boolean) =>
  state.matches('sharing') && state.context.change.kind === 'ads' ? state.context.change.on : kept;
