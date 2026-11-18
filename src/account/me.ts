import { assign, fromPromise, setup, type SnapshotFrom } from 'xstate';

import { call, thrown, whyCallFailed, type CallFailure } from './call';
import { setSharing, shares } from './consent';
import { SessionGone } from './server';
import { askSession, signOut } from './session';
import { withdrawalQueued } from './store';
import { account, LOCAL_ID } from '@/storage/account';
import type { Sharing } from '@/storage/consent';

const sharing = fromPromise<void, boolean>(({ input }) => setSharing(input));

/** Signed out of Google: Delete account is Remove from this phone; the server keeps the account. */
const removes = () => {
  const kept = account();
  return kept?.signedOut === true && !kept.anonymous;
};

// `removing`: what the dialog said when it opened. Remove makes no call (a cookie here may be another
// account's); signed in again meanwhile, nothing goes, though the tap was meant for this dialog.
const deleting = fromPromise<'deleted' | 'notYours', boolean>(async ({ input: removing }) => {
  const kept = account();
  // Only on this phone: nothing on the server to delete.
  if (kept?.id === LOCAL_ID) return 'deleted';
  if (removing) return removes() ? 'deleted' : 'notYours';
  // The cookie may be another account's (killed mid-sign-in): that one is taken over, not deleted.
  const answer = await askSession();
  // Unsure whose cookie it is: deleting could hit an account this phone never showed.
  if (!answer) throw new Error('session check: no answer');
  if (answer.error)
    throw new Error(`session check: ${answer.error.status} ${answer.error.message ?? ''}`);
  if (answer.data && answer.data.user.id !== kept?.id) return 'notYours';
  await call('/account', { method: 'DELETE' }).catch((error: unknown) => {
    // An anonymous session the server ended has nothing left there: clearing the phone is all.
    if (!(error instanceof SessionGone && account()?.anonymous)) throw error;
  });
  return 'deleted';
});

/**
 * Profile's account controls, one call at a time (the switch is off while one runs). Turning sharing on
 * first shows what's shared (`confirming`: agree or cancel). The switch shows its new place at once while
 * the call runs, then what the phone keeps: on goes back if the server didn't take it (turning it off
 * never fails: `setSharing`). Sign out and Delete
 * account each ask first (`asking`), and say there why a try failed; the dialog's action works only while
 * nothing runs. Delete account: once the server has deleted it, `deleted` (provided by the screen) hands
 * over to startup, which clears the phone. Sign out works offline too and keeps everything on this phone
 * (`signOut`): Profile then shows you signed out, with the card to sign in again. A call the server answers
 * with "signed out" says so like any failure; the account is marked signed out (`call`) and the screen
 * offers signing in again.
 */
// Positional generics (no type assertions allowed): context, events, actors, children, actions.
export const me = setup<
  {
    /** The switch's new place while its call runs. */
    sharing: boolean;
    /** Why the last call failed: under the switch, or in the open dialog. */
    error: CallFailure | null;
    /** As the delete dialog opens: it is Remove from this phone (`removes`). */
    removing: boolean;
    /** As the delete dialog opens: a no to sharing still waits for the server, which Remove would lose. */
    unsentNo: boolean;
  },
  | { type: 'share'; on: boolean }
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
    // A dialog opens on a clean slate: what an earlier try said is not this one's answer.
    forget: assign({ error: null }),
  },
}).createMachine({
  id: 'me',
  context: { sharing: false, error: null, removing: false, unsentNo: false },
  initial: 'idle',
  states: {
    idle: {
      on: {
        share: [
          // Turning it on first shows what's shared, as the first question did.
          {
            guard: ({ event }) => event.on,
            target: 'confirming',
            actions: assign({ error: null }),
          },
          { target: 'sharing', actions: assign({ sharing: false, error: null }) },
        ],
        askDelete: 'deleting',
        askSignOut: 'signingOut',
      },
    },
    confirming: {
      on: {
        agree: { target: 'sharing', actions: assign({ sharing: true }) },
        cancel: 'idle',
      },
    },
    sharing: {
      invoke: {
        src: 'sharing',
        input: ({ context }) => context.sharing,
        onDone: 'idle',
        onError: {
          target: 'sharingFailed',
          actions: ({ event }) => console.warn('[consent]', event.error),
        },
      },
    },
    // Says why: the session is gone, no internet, or anything else.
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
            // Only the account row couldn't be written (the cookie is gone by then): the next call's 401
            // marks it.
            onError: {
              target: 'asking',
              actions: [
                assign({ error: 'failed' }),
                ({ event }) => console.warn('[account] sign-out failed', event.error),
              ],
            },
          },
        },
      },
    },
    deleting: {
      entry: ['forget', assign({ removing: removes, unsentNo: () => withdrawalQueued() })],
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
              // Nothing was deleted: the cookie is another account's (an anonymous one kept here was taken
              // over by `askSession`, so Profile shows it), or Remove was tapped after signing in again.
              { target: '#me.idle' },
            ],
            onError: {
              target: 'failing',
              actions: ({ event }) => console.warn('[account] delete failed', event.error),
            },
          },
        },
        // A retry of a delete whose answer was lost finds the session gone with the account: says so.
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

/**
 * Where Profile's switch stands: its new place while the call runs; else the answer this phone keeps
 * (`kept`, the shared snapshot's, which has a write by the time it returns), which a change behind the
 * screen updates too (`hearAnswer`).
 */
export const sharingShown = (state: SnapshotFrom<typeof me>, kept: Sharing | null) =>
  state.matches('sharing') ? state.context.sharing : shares(kept);
