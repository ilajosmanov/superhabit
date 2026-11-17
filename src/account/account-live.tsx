import { useActorRef, useSelector } from '@xstate/react';
import { createContext, use, type ReactNode } from 'react';
import { View } from 'react-native';

import type { Pro } from './paid';
import { accountSnapshot } from './store';
import type { Account } from '@/storage/account';
import type { Sharing } from '@/storage/consent';

const Shared = createContext<{
  account: Account;
  sharing: Sharing | null;
  paid: boolean;
  pro: Pro | null;
} | null>(null);
const SharedId = createContext<string | null>(null);

/** Settings read once before the library mounts, independently of its workout tables. */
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
  // A first read that failed goes to startup's error and Retry; a later one to the crash page.
  if (error && kept) throw new Error(error);
  if (error) return <View className="flex-1" onLayout={() => onError(error)} />;
  // Startup keeps the local placeholder before mounting these reads.
  if (!kept?.account) return null;
  const value = { account: kept.account, sharing: kept.sharing, paid: kept.paid, pro: kept.pro };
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

/** File indexes only change accounts when their folder's id changes. */
export function useAccountId() {
  const id = use(SharedId);
  if (id === null) throw new Error('useAccountId needs AccountProvider above it');
  return id;
}
