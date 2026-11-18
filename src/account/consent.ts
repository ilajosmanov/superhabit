import { getNetworkStateAsync } from 'expo-network';
import { assign, fromPromise, setup } from 'xstate';

import { becomeAnonymous } from './anonymous';
import { call, thrown, whyCallFailed, type CallFailure } from './call';
import { SessionGone } from './server';
import {
  dropWithdrawal,
  keepGrant,
  keepSharing,
  keepWithdrawal,
  queueWithdrawal,
  withdrawalQueued,
} from './store';
import { account, inAccountFolder, LOCAL_ID } from '@/storage/account';
import { answerNow, answerOf, POLICY_VERSION, type Sharing } from '@/storage/consent';
import { settleUnasked, unaskedTraces } from '@/storage/set-files';
import { oneAtATime } from '@/lib/one-at-a-time';

/** Whether this answer (as kept, or the shared snapshot's) shares now: a yes under an older policy doesn't. */
export const shares = (answer: Sharing | null) => answerOf(answer) === true;

/** Whether you share now. */
export const sharingNow = () => answerNow() === true;

/**
 * The sheet asks after a saved workout while a trace waits for an answer under this policy. Never while
 * signed out: Share needs the server, so the first saved workout after signing in asks.
 */
export const asksAfterSave = () => answerNow() === null && !account()?.signedOut && unaskedTraces();

const keep = (traces: boolean) => keepSharing({ traces, policyVersion: POLICY_VERSION });

/** Whether the account shares its traces, as the server has it (any phone it was given on). */
async function givenBefore() {
  // Asked after a pull or a refused upload, never while you wait: 5 s, not the client's 20.
  const data = await call<{ consents: { kind: string; policyVersion: string }[] }>('/me', {
    timeout: 5_000,
  });
  if (!data) throw new Error('/me: no answer');
  return data.consents.some((c) => c.kind === 'traces' && c.policyVersion === POLICY_VERSION);
}

const tell = (granted: boolean) =>
  call('/consent', {
    method: 'PUT',
    body: { kind: 'traces', policyVersion: POLICY_VERSION, granted },
  });

// One consent call at a time: a withdrawal sent again while a yes is on its way would undo the yes.
const inTurn = oneAtATime();

/** Decisions asked for so far: each runs in turn, and one finds out whether a newer one waits behind it. */
let decisions = 0;

/** Your decisions (Share, Not now, Profile's switch) in the order you made them: the newest wins. */
function inOrder(job: (newer: () => boolean) => Promise<void>) {
  const mine = ++decisions;
  return inTurn(() => job(() => decisions !== mine));
}

/** The unasked traces go where the kept answer says, once a trace write in flight has landed. */
const settle = () => inAccountFolder(() => settleUnasked(answerNow()));

/**
 * Gives sharing on the server, which keeps the proof (as a new anonymous user while the account is
 * `local`), then keeps the yes here and shares the traces recorded before any answer. A no you gave before
 * finishes its moves first, so what you declined never becomes shareable. Throws when the server didn't
 * take it; the traces stay where they were.
 */
const grant = () =>
  inOrder(async (newer) => {
    // Nobody on the server yet: the yes needs someone to keep it for.
    await becomeAnonymous();
    // Signed out: no yes without your session (a cookie here may be another account's, asked about at sign-in).
    if (account()?.signedOut) throw new SessionGone();
    if (answerNow() === false) await settle();
    const owner = account()?.id;
    await tell(true);
    // Another account signed in meanwhile: this yes isn't theirs.
    if (account()?.id !== owner) return;
    // You decided again while it was on its way: that decision keeps the answer. The server has this yes,
    // so a withdrawal waits: a newer no sends it, a newer yes drops it (`keepGrant`).
    if (newer()) return queueWithdrawal(POLICY_VERSION);
    keepGrant(POLICY_VERSION);
    // Moves cut short finish at launch.
    await settle().catch((error: unknown) =>
      console.warn('[consent] shared traces not moved yet', error),
    );
  });

/**
 * A no: kept at once, so uploads stop the moment you ask, with a withdrawal queued even when this phone
 * never shared: the account may have a yes from another phone, or from before this one was cleared. Then, in turn,
 * the unasked traces go to `private/` and the server hears the withdrawal; both are finished later if they
 * fail (moves at launch, the withdrawal at the next sync, which for `local` is the first after Share or
 * sign-in).
 */
function decline() {
  keepWithdrawal(POLICY_VERSION);
  return inOrder(async () => {
    await settle().catch((error: unknown) =>
      console.warn('[consent] declined traces not moved yet', error),
    );
    await withdraw().catch((error: unknown) => console.warn('[consent] withdrawal queued', error));
  });
}

/** Profile's switch: a yes needs the server; a no stops sharing here at once, online or not. */
export const setSharing = (granted: boolean) => (granted ? grant() : decline());

/** Tells the server a withdrawal it hasn't heard yet, if there is one; throws when it can't. */
async function withdraw() {
  const kept = account();
  const owner = kept?.id;
  // No session to send it with: it waits for Share or sign-in (sync sends it first then).
  if (!withdrawalQueued() || owner === LOCAL_ID || kept?.signedOut) return;
  await tell(false);
  if (account()?.id === owner) dropWithdrawal();
}

/**
 * The account's answer as the server has it (given or withdrawn on another phone, or before another account
 * or a deletion cleared this one's), kept here after each pull and when an upload is refused, unless a no of this phone's
 * is still on its way. In turn with `setSharing`, so a yes on its way isn't undone. A yes shares the traces
 * waiting for an answer; none in force stops sharing. With none, a phone that never answered still asks.
 * Throws when the server can't be asked.
 */
export const hearAnswer = () =>
  inTurn(async () => {
    const owner = account()?.id;
    const given = await givenBefore();
    if (account()?.id !== owner || withdrawalQueued()) return;
    if (given && !sharingNow()) {
      keepGrant(POLICY_VERSION);
      await settle();
    } else if (!given && sharingNow()) keep(false);
  });

/** Sync's turn: a withdrawal made offline reaches the server; throws when it can't. */
export const tellWithdrawal = () => inTurn(withdraw);

const online = fromPromise(
  async () => (await getNetworkStateAsync()).isInternetReachable !== false,
);
const saving = fromPromise(() => grant());
// shortcut: after a new policy, a yes under the old one stays on the server with the traces it shared
// (nothing new goes up: uploads need the current policy's yes). Decide whether Not now withdraws it before
// `POLICY_VERSION` first changes for real users.
const notNow = fromPromise(() => decline());
// A no kept at once; its moves and withdrawal go on behind a sheet that is gone.
const declineBehind = () =>
  void Promise.resolve()
    .then(decline)
    .catch((error: unknown) => console.warn('[consent] Not now not kept', error));

/**
 * The one question: share your traces to train the counter? Asked in a sheet after the first saved workout
 * that recorded one (`asksAfterSave`), once per policy. Share needs the server (and makes you its anonymous
 * user first); Not now, or swiping the sheet away, keeps a no, and a no is never asked again. So it isn't
 * asked offline, where Share can't work and Not now would be the only answer: the next workout asks. Either way the traces recorded before it
 * follow the answer. Swiped away while Share runs, it is Not now too; after a failed Share it answers
 * nothing, so the traces stay unasked and the next saved workout asks again.
 * Profile's switch changes it later.
 */
// Positional generics (no type assertions allowed): context, events, actors.
export const consent = setup<
  { error: CallFailure | null },
  { type: 'agree' } | { type: 'notNow' } | { type: 'dismiss' },
  {
    online: typeof online;
    saving: typeof saving;
    notNow: typeof notNow;
    whyCallFailed: typeof whyCallFailed;
  }
>({ actors: { online, saving, notNow, whyCallFailed } }).createMachine({
  context: { error: null },
  initial: 'checking',
  states: {
    // Offline (or unknown to fail): done, nothing answered.
    checking: {
      invoke: {
        src: 'online',
        onDone: [{ guard: ({ event }) => event.output, target: 'asking' }, { target: 'done' }],
        onError: 'done',
      },
    },
    asking: {
      on: {
        agree: { target: 'saving', actions: assign({ error: null }) },
        notNow: 'declining',
        dismiss: [
          { guard: ({ context }) => context.error !== null, target: 'done' },
          { target: 'done', actions: declineBehind },
        ],
      },
    },
    saving: {
      // Swiped away: Not now, newer than the Share on its way, which the server then withdraws.
      on: { dismiss: { target: 'done', actions: declineBehind } },
      invoke: {
        src: 'saving',
        onDone: 'done',
        onError: {
          target: 'failing',
          actions: ({ event }) => console.warn('[consent]', event.error),
        },
      },
    },
    failing: {
      on: { dismiss: 'done' },
      invoke: {
        src: 'whyCallFailed',
        input: thrown,
        onDone: { target: 'asking', actions: assign({ error: ({ event }) => event.output }) },
        onError: { target: 'asking', actions: assign({ error: 'failed' }) },
      },
    },
    // The no is kept before anything else runs; only the database refusing it fails, and then the next
    // saved workout asks again.
    declining: {
      invoke: {
        src: 'notNow',
        onDone: 'done',
        onError: {
          target: 'done',
          actions: ({ event }) => console.warn('[consent] Not now not kept', event.error),
        },
      },
    },
    done: { type: 'final' },
  },
});
