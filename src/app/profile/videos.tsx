import { useAccount } from '@/account/account-live';
import { VideosScreen } from '@/account/components/videos-screen';
import { LOCAL_ID } from '@/storage/account';

export default function VideosRoute() {
  const { account, pro, videos } = useAccount();
  return (
    <VideosScreen
      paid={pro !== null}
      signedIn={account.id !== LOCAL_ID && account.signedOut !== true}
      videos={videos}
    />
  );
}
