import { useLocalSearchParams, useRouter } from 'expo-router';

import { useAccount } from '@/account/account-live';
import { SignInCard } from '@/account/components/sign-in-card';
import { useLeave } from '@/bootstrap/leave';
import { CoachScreen, PastReview, type CoachNav } from '@/coach/components/coach-screen';
import { Screen } from '@/components/screen';
import { LOCAL_ID } from '@/storage/account';

export default function CoachRoute() {
  const { write, review } = useLocalSearchParams<{ write?: string; review?: string }>();
  const { account, paid } = useAccount();
  const leave = useLeave();
  const router = useRouter();
  if (account.signedOut || account.id === LOCAL_ID) {
    return (
      <Screen title="Coach">
        <SignInCard signedOut={account.signedOut === true} onReplace={leave.replace} />
      </Screen>
    );
  }
  const nav: CoachNav = {
    onOpen: (id) => router.push({ pathname: '/challenge/[id]', params: { id } }),
    onChange: (suggestion) => router.push({ pathname: '/build', params: { coach: suggestion } }),
    onChallenges: () => router.dismissTo('/challenges'),
    onPro: () => router.push({ pathname: '/pro', params: { from: 'coach' } }),
    onReview: (id) => router.push({ pathname: '/coach', params: { review: id } }),
  };
  if (review) return <PastReview id={review} nav={nav} />;
  return <CoachScreen paid={paid} write={write === 'yes'} nav={nav} />;
}
