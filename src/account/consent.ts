import { call } from './call';
import {
  consentQueued,
  cookieCrossed,
  keepConsentAnswers,
  keepSharing,
  sessionNow,
  type ConsentAnswers,
} from './store';
import { report } from '@/components/usage';
import { account, inAccountFolder } from '@/storage/account';
import { answerNow, answerOf, POLICY_VERSION, type Sharing } from '@/storage/consent';
import { settleUnasked, unaskedTraces } from '@/storage/set-files';
import { warn } from '@/lib/log';

export const shares = (answer: Sharing | null) => answerOf(answer) === true;

export const sharingNow = () => answerNow() === true;

export const asksAfterSave = () => answerNow() === null && !account()?.signedOut && unaskedTraces();

let traceChoice = 0;

export async function saveConsent(answers: ConsentAnswers) {
  const { traces } = answers;
  if (traces === undefined) {
    keepConsentAnswers(answers);
    return;
  }
  const choice = ++traceChoice;
  const owner = account();
  const keep = () => {
    keepConsentAnswers(answers);
    report({ name: 'consent_answered', granted: traces });
  };
  if (traces && answerNow() === false) {
    await inAccountFolder(async () => {
      if (choice !== traceChoice || answerNow() === null) return;
      if (!owner?.anonymous && owner?.id !== account()?.id) return;
      if (answerNow() === false) await settleUnasked(false);
      if (choice === traceChoice) keep();
    });
  } else keep();
  await inAccountFolder(() => settleUnasked(answerNow())).catch((error: unknown) =>
    warn('consent', 'traces not moved yet', error),
  );
}

export const setSharing = (traces: boolean) => saveConsent({ traces });

export async function hearAnswer() {
  if (cookieCrossed() || consentQueued('traces')) return;
  const session = sessionNow();
  const data = await call<{ consents: { kind: string; policyVersion: string }[] }>('/me', {
    timeout: 5_000,
  });
  if (!data) throw new Error('/me: no answer');
  if (session !== sessionNow() || account()?.signedOut || consentQueued('traces')) return;
  const given = data.consents.some(
    (c) => c.kind === 'traces' && c.policyVersion === POLICY_VERSION,
  );
  if (given === sharingNow()) return;

  await inAccountFolder(async () => {
    if (session !== sessionNow() || consentQueued('traces')) return;
    if (given && answerNow() === false) await settleUnasked(false);
    if (consentQueued('traces')) return;
    keepSharing({ traces: given, policyVersion: POLICY_VERSION });
    if (given) await settleUnasked(true);
  });
}
