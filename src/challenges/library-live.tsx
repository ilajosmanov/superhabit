import { useActorRef, useSelector } from '@xstate/react';
import { createContext, use, type ReactNode } from 'react';
import { View } from 'react-native';

import { librarySnapshot } from './library-snapshot';
import { yourRuns, type Library, type Yours } from './library-view';
import { useToday } from '@/components/today';

const Shared = createContext<Library | null>(null);
const SharedRuns = createContext<readonly Yours[] | null>(null);

/**
 * The library's tables, read once for the whole app and kept current by every write (`librarySnapshot`),
 * so a page pushed later has them on its first frame, a page opened by a save included.
 */
export function LibraryProvider({
  children,
  onRead,
}: {
  children: ReactNode;
  /** The first read is done and the screens under it are laid out, or (with `error`) it failed. */
  onRead: (error?: string) => void;
}) {
  const today = useToday();
  const snapshot = useActorRef(librarySnapshot);
  const library = useSelector(snapshot, ({ context }) => context.value);
  const error = useSelector(snapshot, ({ context }) => context.error);
  // A first read that failed goes to startup's error and Retry; a later one to the crash page, never on
  // with rows that are no longer what is kept.
  if (error && library) throw new Error(error);
  if (error) return <View className="flex-1" onLayout={() => onRead(error)} />;
  if (!library) return null;
  const running = yourRuns(library, today);
  return (
    <Shared value={library}>
      <SharedRuns value={running}>
        {/* Laid out once the screens under it have committed (Expo's way to hide the splash); a later
          layout tells startup again, which it ignores once ready. */}
        <View className="flex-1" onLayout={() => onRead()}>
          {children}
        </View>
      </SharedRuns>
    </Shared>
  );
}

/** The complete shared snapshot, available synchronously on every screen's first render. */
export function useLibrary(): Library {
  const library = use(Shared);
  if (!library) throw new Error('useLibrary needs LibraryProvider above it');
  return library;
}

/** Current runs are derived once per snapshot and day. */
export function useYourRuns() {
  const running = use(SharedRuns);
  if (!running) throw new Error('useYourRuns needs LibraryProvider above it');
  return running;
}
