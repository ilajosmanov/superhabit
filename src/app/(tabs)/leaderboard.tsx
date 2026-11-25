import { useNavigation, useIsFocused } from 'expo-router';
import { useTranslation } from 'react-i18next';

import { SignInCard } from '@/account/components/sign-in-card';
import { useSurprise } from '@/challenges/components/surprise-sheet';
import { useAccount } from '@/account/account-live';
import { Screen } from '@/components/screen';
import { LeagueScreen } from '@/leaderboard/components/league-screen';
import { useStreak } from '@/streak/streak-live';
import { useLeave } from '@/bootstrap/leave';
import { Later } from '@/components/later';

function Leaderboard() {
  const navigation = useNavigation();
  const { t } = useTranslation();
  const { account } = useAccount();
  const streak = useStreak();
  const surprise = useSurprise();
  const leave = useLeave();
  if (account.anonymous || account.signedOut) {
    return (
      <Screen label={t('screens.leagueLabel')} title={t('screens.league')}>
        <SignInCard signedOut={account.signedOut === true} onReplace={leave.replace} />
      </Screen>
    );
  }
  return (
    <LeagueScreen
      tab={(event, listener) => navigation.addListener(event, listener)}
      streak={streak.status === 'done' ? streak.current : streak.current + 1}
      onScore={surprise.pick}
    >
      {surprise.sheet}
    </LeagueScreen>
  );
}

export default function LeaderboardRoute() {
  return (
    <Later now={useIsFocused()}>
      <Leaderboard />
    </Later>
  );
}
