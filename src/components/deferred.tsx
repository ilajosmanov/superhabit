import { useIsFocused } from 'expo-router';
import { useDeferredValue, type ReactNode } from 'react';

export function Deferred({ children }: { children: ReactNode }) {
  const shown = useDeferredValue(true, useIsFocused());
  return shown ? children : null;
}
