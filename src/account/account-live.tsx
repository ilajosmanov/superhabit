import { useLiveQuery } from 'drizzle-orm/expo-sqlite';
import { createContext, use, type ReactNode } from 'react';
import { View } from 'react-native';

import { paidRows } from '@/account/paid';
import { accountRows, readAccount, type Account } from '@/storage/account';
import { readSharing, sharingRows, type Sharing } from '@/storage/consent';

const Shared = createContext<{ account: Account; sharing: Sharing | null; paid: boolean } | null>(
  null,
);
const SharedId = createContext<string | null>(null);

/** Settings read once before the library mounts, independently of its workout tables. */
export function AccountProvider({
  children,
  onError,
}: {
  children: ReactNode;
  onError: (error: string) => void;
}) {
  const queries = [
    useLiveQuery(accountRows()),
    useLiveQuery(sharingRows()),
    useLiveQuery(paidRows()),
  ] as const;
  const [accounts, answers, paid] = queries;
  // Later read failures keep the last settings; first-read failures go to startup Retry.
  const failed = queries.find(({ error, updatedAt }) => error && !updatedAt);
  if (failed) return <View className="flex-1" onLayout={() => onError(String(failed.error))} />;
  if (queries.some(({ updatedAt }) => !updatedAt)) return null;
  // Startup keeps the local placeholder before mounting these reads.
  const [kept] = accounts.data;
  if (!kept) return null;
  const account = readAccount(kept.value);
  const value = {
    account,
    sharing: readSharing(answers.data[0]?.value),
    paid: paid.data.length > 0,
  };
  return (
    <Shared value={value}>
      <SharedId value={account.id}>{children}</SharedId>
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
