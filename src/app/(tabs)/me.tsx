import { useIsFocused } from 'expo-router';
import { ProfileScreen } from '@/account/components/profile-screen';
import { chooseTheme } from '@/bootstrap/appearance';
import { useLeave } from '@/bootstrap/leave';
import { useAccount } from '@/account/account-live';
import { Later } from '@/components/later';

function Me() {
  const { account, sharing, pro } = useAccount();
  return (
    <ProfileScreen
      account={account}
      sharing={sharing}
      pro={pro}
      leave={useLeave()}
      onTheme={chooseTheme}
    />
  );
}

export default function MeRoute() {
  return (
    <Later now={useIsFocused()}>
      <Me />
    </Later>
  );
}
