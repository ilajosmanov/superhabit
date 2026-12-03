import { useActorRef, useSelector } from '@xstate/react';
import { useNavigationContainerRef, useRouter } from 'expo-router';
import { createContext, use, type ReactNode } from 'react';
import { View } from 'react-native';

import { librarySnapshot } from './library-snapshot';
import { yourRuns, type Library, type Yours } from './library-view';
import { keepReminders } from './reminders-live';
import { useToday } from '@/components/today';
import type { Day } from '@/lib/day';

const Shared = createContext<Library | null>(null);
const SharedRuns = createContext<readonly Yours[] | null>(null);

export function LibraryProvider({
  children,
  onRead,
  arenaEnds,
}: {
  children: ReactNode;
  onRead: (error?: string) => void;
  arenaEnds: () => ReadonlyMap<string, Day>;
}) {
  const today = useToday();
  const snapshot = useActorRef(librarySnapshot);
  const router = useRouter();
  const navigation = useNavigationContainerRef();
  const reminders = useActorRef(keepReminders, {
    input: { snapshot, arenaEnds, router, navigation },
  });
  const library = useSelector(snapshot, ({ context }) => context.value);
  const error = useSelector(snapshot, ({ context }) => context.error);
  if (error && library) throw new Error(error);
  if (error) return <View className="flex-1" onLayout={() => onRead(error)} />;
  if (!library) return null;
  const running = yourRuns(library, today);
  return (
    <Shared value={library}>
      <SharedRuns value={running}>
        <View
          className="flex-1"
          onLayout={() => {
            reminders.send({ type: 'ready' });
            onRead();
          }}
        >
          {children}
        </View>
      </SharedRuns>
    </Shared>
  );
}

export function useLibrary(): Library {
  const library = use(Shared);
  if (!library) throw new Error('useLibrary needs LibraryProvider above it');
  return library;
}

export function useYourRuns() {
  const running = use(SharedRuns);
  if (!running) throw new Error('useYourRuns needs LibraryProvider above it');
  return running;
}
