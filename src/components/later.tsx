import { useDeferredValue, type ReactNode } from 'react';

export function Later({ now = false, children }: { now?: boolean; children: ReactNode }) {
  return useDeferredValue(true, now) ? children : null;
}
