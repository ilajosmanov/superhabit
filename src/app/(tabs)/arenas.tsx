import { useIsFocused, useNavigation } from 'expo-router';

import { useAccount } from '@/account/account-live';
import { SignInCard } from '@/account/components/sign-in-card';
import { ArenasScreen } from '@/arenas/components/arenas-screen';
import { useLeave } from '@/bootstrap/leave';
import { Later } from '@/components/later';
import { Screen } from '@/components/screen';
import { useToday } from '@/components/today';

function Arenas() {
  const navigation = useNavigation();
  const { account } = useAccount();
  const leave = useLeave();
  const today = useToday();
  if (account.signedOut) {
    return (
      <Screen label="ARENAS" title="Arenas">
        <SignInCard signedOut onReplace={leave.replace} />
      </Screen>
    );
  }
  return (
    <ArenasScreen
      screen={(event, listener) => navigation.addListener(event, listener)}
      today={today}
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
