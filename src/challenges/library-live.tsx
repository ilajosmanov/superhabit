import { useActorRef, useSelector } from '@xstate/react';
import { createContext, use, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';

import { librarySnapshot } from './library-snapshot';
import { yourRuns, type Library, type Yours } from './library-view';
import { useToday } from '@/components/today';

const Shared = createContext<Library | null>(null);
const SharedRuns = createContext<readonly Yours[] | null>(null);

export function LibraryProvider({
  children,
  onRead,
}: {
  children: ReactNode;
  onRead: (error?: string) => void;
}) {
  const today = useToday();
  const { i18n } = useTranslation();
  const snapshot = useActorRef(librarySnapshot);
  const library = useSelector(snapshot, ({ context }) => context.value);
  const error = useSelector(snapshot, ({ context }) => context.error);
  if (error && library) throw new Error(error);
  if (error) return <View className="flex-1" onLayout={() => onRead(error)} />;
  if (!library) return null;
  const running = yourRuns(library, today, i18n.language);
  return (
    <Shared value={library}>
      <SharedRuns value={running}>
        <View className="flex-1" onLayout={() => onRead()}>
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
