import { createContext, use, useSyncExternalStore, type ReactNode } from 'react';

import { withCloud } from './with-cloud';
import { useAccount, useAccountId } from '@/account/account-live';
import { cloudUri } from '@/account/cloud-video';
import { sharedVideos, subscribeVideos } from '@/storage/set-files';

const Shared = createContext<ReadonlyMap<string, readonly string[]> | null>(null);

export function VideosProvider({ children }: { children: ReactNode }) {
  const id = useAccountId();
  const local = useSyncExternalStore(subscribeVideos, () => sharedVideos(id));
  const { account, videos: cloud } = useAccount();
  const takes = account?.signedOut ? [] : cloud.takes;
  return <Shared value={withCloud(local, takes, cloudUri)}>{children}</Shared>;
}

export function useVideos() {
  const videos = use(Shared);
  if (!videos) throw new Error('useVideos needs VideosProvider above it');
  return videos;
}
