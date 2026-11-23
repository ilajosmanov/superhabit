import { useIsFocused, useRouter } from 'expo-router';
import { ProfileScreen } from '@/account/components/profile-screen';
import { chooseTheme } from '@/bootstrap/appearance';
import { useLeave } from '@/bootstrap/leave';
import { useAccount } from '@/account/account-live';
import { Later } from '@/components/later';
import { chooseLanguage, chosenLanguage } from '@/i18n/i18n';

function Me() {
  const router = useRouter();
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
      language={chosenLanguage()}
      onLanguage={(choice) => void chooseLanguage(choice).then(() => router.navigate('/me'))}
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
