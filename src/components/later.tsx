import { useDeferredValue, useState, type ReactNode } from 'react';

export function Later({ now = false, children }: { now?: boolean; children: ReactNode }) {
  const [seen, setSeen] = useState(now);
  if (now && !seen) setSeen(true);
  return useDeferredValue(true, false) || seen ? children : null;
}
