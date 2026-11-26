import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { fromCallback, type EventObject } from 'xstate';
import { warn } from '@/lib/log';

export const keepAwake = fromCallback<EventObject, string>(({ input }) => {
  const active = activateKeepAwakeAsync(input);
  void active.catch((error) => warn('session', 'could not keep the screen awake', error));
  return () => {
    void active
      .then(() => deactivateKeepAwake(input))
      .catch((error) => warn('session', 'could not release the wake lock', error));
  };
});
