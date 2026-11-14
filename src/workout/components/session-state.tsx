import { createContext, use } from 'react';

import type { SessionActor } from '@/workout/session/session-view';

export const SessionState = createContext<SessionActor | null>(null);

/** Time displays subscribe here so each second leaves the rest of the screen alone. */
export function useSession() {
  const session = use(SessionState);
  if (!session) throw new Error('useSession needs SessionState above it');
  return session;
}
