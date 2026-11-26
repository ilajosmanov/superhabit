import * as ScreenOrientation from 'expo-screen-orientation';
import { Platform } from 'react-native';
import { fromCallback } from 'xstate';

import type { Orientation } from '@/exercises/exercise';
import { warn } from '@/lib/log';

type LockEvent = { type: 'lock'; orientation: Orientation };

export const orientationLock = fromCallback<LockEvent, Orientation>(({ input, receive }) => {
  const { lockAsync, OrientationLock } = ScreenOrientation;
  const lock = (o: Orientation) =>
    void lockAsync(
      o === 'landscape'
        ? OrientationLock.LANDSCAPE
        : Platform.OS === 'ios'
          ? OrientationLock.PORTRAIT_UP
          : OrientationLock.PORTRAIT,
    ).catch((error) => warn('orientation', 'could not lock', error));
  lock(input);
  receive((event) => lock(event.orientation));
  return () => lock('portrait');
});
