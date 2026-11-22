import { useActorRef, useSelector } from '@xstate/react';
import { createContext, use, type ReactNode } from 'react';
import { View } from 'react-native';

import { accountSnapshot, type CloudVideos, type Pro } from './store';
import type { Account } from '@/storage/account';
import type { Sharing } from '@/storage/consent';

const Shared = createContext<{
  account: Account;
  sharing: Sharing | null;
  ads: boolean;
  paid: boolean;
  pro: Pro | null;
  videos: CloudVideos;
} | null>(null);
const SharedId = createContext<string | null>(null);

export function AccountProvider({
  children,
  onError,
}: {
  children: ReactNode;
  onError: (error: string) => void;
}) {
  const snapshot = useActorRef(accountSnapshot);
  const kept = useSelector(snapshot, ({ context }) => context.value);
  const error = useSelector(snapshot, ({ context }) => context.error);
  if (error && kept) throw new Error(error);
  if (error) return <View className="flex-1" onLayout={() => onError(error)} />;
  if (!kept?.account) return null;
  const value = {
    account: kept.account,
    sharing: kept.sharing,
    ads: kept.ads,
    paid: kept.paid,
    pro: kept.pro,
    videos: kept.videos,
  };
  return (
    <Shared value={value}>
      <SharedId value={kept.account.id}>{children}</SharedId>
    </Shared>
  );
}

export function useAccount() {
  const value = use(Shared);
  if (!value) throw new Error('useAccount needs AccountProvider above it');
  return value;
}

export function useAccountId() {
  const id = use(SharedId);
  if (id === null) throw new Error('useAccountId needs AccountProvider above it');
  return id;
}
