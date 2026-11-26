import { useIsFocused, useNavigation } from 'expo-router';

import { useAccount } from '@/account/account-live';
import { SignInCard } from '@/account/components/sign-in-card';
import { ArenasScreen } from '@/arenas/components/arenas-screen';
import { PublicArenas } from '@/arenas/components/public-arenas';
import { useLeave } from '@/bootstrap/leave';
import { Later } from '@/components/later';
import { LOCAL_ID } from '@/storage/account';
import { useToday } from '@/components/today';

function Arenas() {
  const navigation = useNavigation();
  const { account } = useAccount();
  const leave = useLeave();
  const today = useToday();
  if (account.signedOut || account.id === LOCAL_ID) {
    return (
      <PublicArenas
        key={account.id}
        screen={navigation}
        signIn={<SignInCard signedOut={account.signedOut === true} onReplace={leave.replace} />}
      />
    );
  }
  return (
    <ArenasScreen
      key={account.id}
      screen={navigation}
      today={today}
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
