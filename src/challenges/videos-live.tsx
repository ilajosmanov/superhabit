import { createContext, use, useSyncExternalStore, type ReactNode } from 'react';

import { useAccountId } from '@/account/account-live';
import { sharedVideos, subscribeVideos } from '@/storage/set-files';

const Shared = createContext<ReadonlyMap<string, readonly string[]> | null>(null);

export function VideosProvider({ children }: { children: ReactNode }) {
  const id = useAccountId();
  const videos = useSyncExternalStore(subscribeVideos, () => sharedVideos(id));
  return <Shared value={videos}>{children}</Shared>;
}

export function useVideos() {
  const videos = use(Shared);
  if (!videos) throw new Error('useVideos needs VideosProvider above it');
  return videos;
}
