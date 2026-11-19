import { ProfileScreen } from '@/account/components/profile-screen';
import { chooseTheme } from '@/bootstrap/appearance';
import { useLeave } from '@/bootstrap/leave';
import { useAccount } from '@/account/account-live';

export default function MeRoute() {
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
