import { useIsFocused, useNavigation } from 'expo-router';

import { useAccount } from '@/account/account-live';
import { SignInButton, SignInCard } from '@/account/components/sign-in-card';
import { ArenasScreen } from '@/arenas/components/arenas-screen';
import { PublicArenas } from '@/arenas/components/public-arenas';
import { useLeave } from '@/bootstrap/leave';
import { toEntry } from '@/challenges/catalog';
import { entryViews } from '@/challenges/components/exercise-stack';
import { useLibrary } from '@/challenges/library-live';
import { ownChallenges, readyMade } from '@/challenges/library-view';
import { Later } from '@/components/later';
import { LOCAL_ID } from '@/storage/account';
import { useToday } from '@/components/today';
import type { Challenge } from '@/workout/plan/plan';

function Arenas() {
  const navigation = useNavigation();
  const { account } = useAccount();
  const leave = useLeave();
  const today = useToday();
  const library = useLibrary();
  const entries = (list: readonly { id: string; version: Challenge }[]) =>
    list.map(({ id, version }) => toEntry(id, version));
  if (account.signedOut || account.id === LOCAL_ID) {
    return (
      <PublicArenas
        key={account.id}
        screen={navigation}
        signedOut={account.signedOut === true}
        signIn={<SignInButton onReplace={leave.replace} />}
      />
    );
  }
  return (
    <ArenasScreen
      key={account.id}
      screen={navigation}
      today={today}
      picks={{
        own: entries(ownChallenges(library)),
        ready: entries(readyMade(library)),
        views: entryViews,
      }}
      signIn={account.anonymous ? <SignInCard signedOut={false} onReplace={leave.replace} /> : null}
    />
  );
}

export default function ArenasRoute() {
  return (
    <Later now={useIsFocused()}>
      <Arenas />
    </Later>
  );
}
