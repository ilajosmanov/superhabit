import { AppState } from 'react-native';
import { fromCallback } from 'xstate';

import { reportForeground } from '@/components/usage';

export const foregroundTime = fromCallback(() => {
  let since = AppState.currentState === 'background' ? null : Date.now();
  const listener = AppState.addEventListener('change', (state) => {
    if (state === 'active') since ??= Date.now();
    else if (state === 'background' && since !== null) {
      reportForeground(Date.now() - since);
      since = null;
    }
  });
  return () => listener.remove();
});
