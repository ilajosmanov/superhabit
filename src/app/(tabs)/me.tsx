import { useIsFocused } from 'expo-router';
import { ProfileScreen } from '@/account/components/profile-screen';
import { chooseTheme } from '@/bootstrap/appearance';
import { useLeave } from '@/bootstrap/leave';
import { useAccount } from '@/account/account-live';
import { RemindersRow } from '@/challenges/components/reminders-row';
import { Later } from '@/components/later';

function Me() {
  const { account, sharing, ads, pro, videos } = useAccount();
  return (
    <ProfileScreen
      account={account}
      sharing={sharing}
      ads={ads}
      pro={pro}
      videos={videos}
      leave={useLeave()}
      onTheme={chooseTheme}
      reminders={<RemindersRow />}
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
