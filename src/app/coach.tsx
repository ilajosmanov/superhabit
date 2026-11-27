import { useLocalSearchParams, useRouter } from 'expo-router';

import { useAccount } from '@/account/account-live';
import { SignInButton } from '@/account/components/sign-in-card';
import { useLeave } from '@/bootstrap/leave';
import { useSurprise } from '@/challenges/components/surprise-sheet';
import { useYourRuns } from '@/challenges/library-live';
import { rowHref, todayPlan } from '@/challenges/today-plan';
import { CoachScreen, PastReview, type CoachNav } from '@/coach/components/coach-screen';
import { SignedOutCoach } from '@/coach/components/empty-coach';
import { LOCAL_ID } from '@/storage/account';

export default function CoachRoute() {
  const { write, review } = useLocalSearchParams<{ write?: string; review?: string }>();
  const { account, paid } = useAccount();
  const leave = useLeave();
  const router = useRouter();
  const plan = todayPlan(useYourRuns());
  const surprise = useSurprise();
  if (account.signedOut || account.id === LOCAL_ID) {
    return (
      <SignedOutCoach
        signedOut={account.signedOut === true}
        signIn={<SignInButton onReplace={leave.replace} />}
      />
    );
  }
  const nav: CoachNav = {
    onOpen: (id) => router.push({ pathname: '/challenge/[id]', params: { id } }),
    onChange: (suggestion) => router.push({ pathname: '/build', params: { coach: suggestion } }),
    onChallenges: () => router.dismissTo('/challenges'),
    onTrain: () => {
      const [next] = plan.rows;
      if (plan.left > 0 && next) router.push(rowHref(next));
      else surprise.pick();
    },
    onPro: () => router.push({ pathname: '/pro', params: { from: 'coach' } }),
    onReview: (id) => router.push({ pathname: '/coach', params: { review: id } }),
  };
  if (review) return <PastReview id={review} nav={nav} />;
  return (
    <>
      <CoachScreen paid={paid} write={write === 'yes'} nav={nav} />
      {surprise.sheet}
    </>
  );
}
