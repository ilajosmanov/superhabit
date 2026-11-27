import { becomeAnonymous } from './anonymous';
import { inOrder, sendConsent, withdraw } from './consent';
import { installFacts } from './install-facts';
import { SessionGone } from './server';
import {
  ADS_POLICY_VERSION,
  adsGiven,
  keepDecline,
  keepGrant,
  keepWithdrawal,
  queueWithdrawal,
} from './store';
import { account } from '@/storage/account';
import { warn } from '@/lib/log';

const grantAds = () =>
  inOrder('ads', async (newer) => {
    const install = await installFacts();
    await becomeAnonymous();
    const kept = account();
    if (!kept || kept.signedOut) throw new SessionGone('signed out');
    if (newer()) return;
    const owner = kept.id;
    if (!(await sendConsent(owner, 'ads', true, install))) throw new SessionGone('signed out');
    if (account()?.id !== owner) return;
    if (newer()) return queueWithdrawal('ads', ADS_POLICY_VERSION);
    keepGrant('ads', ADS_POLICY_VERSION);
  });

function declineAds() {
  if (adsGiven()) keepWithdrawal('ads', ADS_POLICY_VERSION);
  else keepDecline('ads', ADS_POLICY_VERSION);
  return inOrder('ads', () =>
    withdraw().catch((error: unknown) => warn('ads', 'withdrawal queued', error)),
  );
}

export const setAds = (granted: boolean) => (granted ? grantAds() : declineAds());
