import { becomeAnonymous } from './anonymous';
import { cookieTurn } from './auth-client';
import { call } from './call';
import type { installFacts } from './install-facts';
import { SessionGone } from './server';
import {
  ADS_POLICY_VERSION,
  cookieCrossed,
  dropWithdrawal,
  keepGrant,
  keepSharing,
  keepWithdrawal,
  queueWithdrawal,
  withdrawalQueued,
  type ConsentKind,
} from './store';
import { report } from '@/components/usage';
import { account, inAccountFolder, LOCAL_ID } from '@/storage/account';
import { answerNow, answerOf, POLICY_VERSION, type Sharing } from '@/storage/consent';
import { settleUnasked, unaskedTraces } from '@/storage/set-files';
import { oneAtATime } from '@/lib/one-at-a-time';
import { warn } from '@/lib/log';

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

const VERSION: Record<ConsentKind, string> = { traces: POLICY_VERSION, ads: ADS_POLICY_VERSION };

export const sendConsent = (
  owner: string,
  kind: ConsentKind,
  granted: boolean,
  install?: Awaited<ReturnType<typeof installFacts>>,
) =>
  cookieTurn(async () => {
    const kept = account();
    if (kept?.id !== owner || kept.signedOut || owner === LOCAL_ID || cookieCrossed()) return false;
    await call('/consent', {
      method: 'PUT',
      body: { kind, policyVersion: VERSION[kind], granted, ...(install && { install }) },
    });
    return true;
  });

const inTurn = oneAtATime();

const decisions: Record<ConsentKind, number> = { traces: 0, ads: 0 };

export function inOrder(kind: ConsentKind, job: (newer: () => boolean) => Promise<void>) {
  const mine = ++decisions[kind];
  return inTurn(() => job(() => decisions[kind] !== mine));
}

const settle = (owner = account()?.id) =>
  inAccountFolder(async () => {
    if (account()?.id === owner) await settleUnasked(answerNow());
  });

const grant = () =>
  inOrder('traces', async (newer) => {
    await becomeAnonymous();
    const kept = account();
    if (!kept || kept.signedOut) throw new SessionGone('signed out');
    const owner = kept.id;
    if (answerNow() === false) await settle(owner);
    if (!(await sendConsent(owner, 'traces', true))) throw new SessionGone('signed out');
    if (account()?.id !== owner) return;
    if (newer()) return queueWithdrawal('traces', POLICY_VERSION);
    keepGrant('traces', POLICY_VERSION);
    report({ name: 'consent_answered', granted: true });
    await settle(owner).catch((error: unknown) =>
      warn('consent', 'shared traces not moved yet', error),
    );
  });

function decline() {
  keepWithdrawal('traces', POLICY_VERSION);
  report({ name: 'consent_answered', granted: false });
  return inOrder('traces', async () => {
    await settle().catch((error: unknown) =>
      warn('consent', 'declined traces not moved yet', error),
    );
    await withdraw().catch((error: unknown) => warn('consent', 'withdrawal queued', error));
  });
}

export const setSharing = (granted: boolean) => (granted ? grant() : decline());

export async function withdraw() {
  const owner = account()?.id;
  if (!owner || owner === LOCAL_ID) return;
  for (const kind of ['traces', 'ads'] as const) {
    if (!withdrawalQueued(kind)) continue;
    if (!(await sendConsent(owner, kind, false))) return;
    if (account()?.id !== owner) return;
    dropWithdrawal(kind);
  }
}

export const hearAnswer = () =>
  inTurn(async () => {
    const owner = account()?.id;
    const given = await givenBefore();
    if (account()?.id !== owner || withdrawalQueued('traces')) return;
    if (given && !sharingNow()) {
      keepGrant('traces', POLICY_VERSION);
      await settle();
    } else if (!given && sharingNow()) keep(false);
  });

export const tellWithdrawal = () => inTurn(withdraw);
