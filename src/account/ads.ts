import { becomeAnonymous } from './anonymous';
import { call } from './call';
import { inOrder, tell, withdraw } from './consent';
import { adsAsked, installFacts } from './install-facts';
import { SessionGone } from './server';
import {
  ADS_POLICY_VERSION,
  adsAnswered,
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
    if (account()?.signedOut) throw new SessionGone('signed out');
    if (newer()) return;
    const owner = account()?.id;
    await tell('ads', true, install);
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

export async function adsOnWhereNotAsked() {
  if (!adsAsked || adsAnswered()) return;
  const data = await call<{ asksAds: boolean }>('/me');
  if (data?.asksAds === false && !adsAnswered()) await grantAds();
}
