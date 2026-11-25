import { useActorRef, useSelector } from '@xstate/react';
import { createContext, use, type ReactNode } from 'react';

import { entryOf, type Entry } from './entry';
import { followers, type Followers } from './follow';
import type { Report } from './report';
import { coachSnapshot, type Kept } from './store';
import { useAccount } from '@/account/account-live';
import { useLibrary } from '@/challenges/library-live';
import { useToday } from '@/components/today';
import { aliveDays } from '@/streak/streak';

const Shared = createContext<{ kept: Kept | null; followers: Followers } | null>(null);

export function CoachProvider({ children }: { children: ReactNode }) {
  const snapshot = useActorRef(coachSnapshot);
  const following = useActorRef(followers);
  const value = useSelector(snapshot, ({ context }) => context.value);
  const error = useSelector(snapshot, ({ context }) => context.error);
  if (error) throw new Error(error);
  if (!value) return null;
  return <Shared value={{ kept: value.kept, followers: following }}>{children}</Shared>;
}

function useShared() {
  const value = use(Shared);
  if (!value) throw new Error('Coach hooks need CoachProvider above them');
  return value;
}

export const useKeptReport = (): Kept | null => useShared().kept;

export const useFollowers = (): Followers => useShared().followers;

export function useEntryFor(): (report: Report | null) => Entry {
  const { paid } = useAccount();
  const library = useLibrary();
  const today = useToday();
  const alive = aliveDays(library.workouts, library.sets);
  return (report) => entryOf({ paid, alive, report, today });
}

export function useCoachEntry(): Entry {
  const kept = useKeptReport();
  return useEntryFor()(kept?.report ?? null);
}
