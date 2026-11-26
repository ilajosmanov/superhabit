import { useActorRef, useSelector } from '@xstate/react';
import { createContext, use, type ReactNode } from 'react';
import { View } from 'react-native';

import { arenasSnapshot } from './store';

const Shared = createContext<{ seasonSeen: string | null; welcomed: boolean } | null>(null);

export function ArenasProvider({
  children,
  onError,
}: {
  children: ReactNode;
  onError: (error: string) => void;
}) {
  const snapshot = useActorRef(arenasSnapshot);
  const kept = useSelector(snapshot, ({ context }) => context.value);
  const error = useSelector(snapshot, ({ context }) => context.error);
  if (error && kept) throw new Error(error);
  if (error) return <View className="flex-1" onLayout={() => onError(error)} />;
  if (!kept) return null;
  return <Shared value={kept}>{children}</Shared>;
}

function useShared() {
  const kept = use(Shared);
  if (!kept) throw new Error('arena settings need ArenasProvider above them');
  return kept;
}

export const useSeasonSeen = () => useShared().seasonSeen;

export const useWelcomed = () => useShared().welcomed;
