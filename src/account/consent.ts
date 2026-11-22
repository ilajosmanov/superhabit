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
import { report } from '@/components/usage';
import { account, inAccountFolder, LOCAL_ID } from '@/storage/account';
import { answerNow, answerOf, POLICY_VERSION, type Sharing } from '@/storage/consent';
import { settleUnasked, unaskedTraces } from '@/storage/set-files';
import { oneAtATime } from '@/lib/one-at-a-time';

export const shares = (answer: Sharing | null) => answerOf(answer) === true;

export const sharingNow = () => answerNow() === true;

export const asksAfterSave = () => answerNow() === null && !account()?.signedOut && unaskedTraces();

const keep = (traces: boolean) => keepSharing({ traces, policyVersion: POLICY_VERSION });

async function givenBefore() {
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

const inTurn = oneAtATime();

let decisions = 0;

function inOrder(job: (newer: () => boolean) => Promise<void>) {
  const mine = ++decisions;
  return inTurn(() => job(() => decisions !== mine));
}

const settle = () => inAccountFolder(() => settleUnasked(answerNow()));

const grant = () =>
  inOrder(async (newer) => {
    await becomeAnonymous();
    if (account()?.signedOut) throw new SessionGone();
    if (answerNow() === false) await settle();
    const owner = account()?.id;
    await tell(true);
    if (account()?.id !== owner) return;
    if (newer()) return queueWithdrawal(POLICY_VERSION);
    keepGrant(POLICY_VERSION);
    report({ name: 'consent_answered', granted: true });
    await settle().catch((error: unknown) =>
      console.warn('[consent] shared traces not moved yet', error),
    );
  });

function decline() {
  keepWithdrawal(POLICY_VERSION);
  report({ name: 'consent_answered', granted: false });
  return inOrder(async () => {
    await settle().catch((error: unknown) =>
      console.warn('[consent] declined traces not moved yet', error),
    );
    await withdraw().catch((error: unknown) => console.warn('[consent] withdrawal queued', error));
  });
}

export const setSharing = (granted: boolean) => (granted ? grant() : decline());

async function withdraw() {
  const kept = account();
  const owner = kept?.id;
  if (!withdrawalQueued() || owner === LOCAL_ID || kept?.signedOut) return;
  await tell(false);
  if (account()?.id === owner) dropWithdrawal();
}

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

export const tellWithdrawal = () => inTurn(withdraw);

const online = fromPromise(
  async () => (await getNetworkStateAsync()).isInternetReachable !== false,
);
const saving = fromPromise(() => grant());
// shortcut: after a new policy, a yes under the old one stays on the server with the traces it shared
// (nothing new goes up: uploads need the current policy's yes). Decide whether Not now withdraws it before
// `POLICY_VERSION` first changes for real users.
const notNow = fromPromise(() => decline());
const declineBehind = () =>
  void Promise.resolve()
    .then(decline)
    .catch((error: unknown) => console.warn('[consent] Not now not kept', error));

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
