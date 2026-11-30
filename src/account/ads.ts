import { call } from './call';
import { saveConsent } from './consent';
import { adsAsked } from './install-facts';
import { adsAnswered, cookieCrossed, sessionNow } from './store';

export const setAds = (ads: boolean) => saveConsent({ ads });

export async function adsOnWhereNotAsked() {
  if (!adsAsked || adsAnswered() || cookieCrossed()) return;
  const session = sessionNow();
  const data = await call<{ asksAds: boolean }>('/me');
  if (data?.asksAds === false && sessionNow() === session && !adsAnswered()) await setAds(true);
}
