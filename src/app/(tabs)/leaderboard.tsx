import { useNavigation } from 'expo-router';

import { SignInCard } from '@/account/components/sign-in-card';
import { useSurprise } from '@/challenges/components/surprise-sheet';
import { useAccount } from '@/account/account-live';
import { Screen } from '@/components/screen';
import { LeagueScreen } from '@/leaderboard/components/league-screen';
import { useStreak } from '@/streak/streak-live';
import { useLeave } from '@/bootstrap/leave';

/**
 * League: refreshed each time the tab gains focus, and on return to the app while it is in front. With
 * no points yet, a random set is a tap away, as on Home. Not signed in with Google, or signed out by the
 * server, the sign-in card stands in for the board, which isn't read.
 */
export default function LeaderboardRoute() {
  const navigation = useNavigation();
  const { account } = useAccount();
  const streak = useStreak();
  const surprise = useSurprise();
  const leave = useLeave();
  if (account.anonymous || account.signedOut) {
    return (
      <Screen label="LEAGUE" title="League">
        <SignInCard signedOut={account.signedOut === true} onReplace={leave.replace} />
      </Screen>
    );
  }
  return (
    <LeagueScreen
      tab={(event, listener) => navigation.addListener(event, listener)}
      // The days in a row your next set makes: today's done already counts in the streak.
      streak={streak.status === 'done' ? streak.current : streak.current + 1}
      onScore={surprise.pick}
    >
      {surprise.sheet}
    </LeagueScreen>
  );
}
