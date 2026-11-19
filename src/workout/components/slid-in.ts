import { useNavigation, type NativeStackNavigationProp } from 'expo-router';
import { useState, useSyncExternalStore } from 'react';

// shortcut: subscribes after the first commit, so a page that suspends past its slide (async routes) would
// miss the event and stay blank; record transitionEnd in the root stack's screenListeners then.
export function useSlidIn() {
  const navigation = useNavigation<NativeStackNavigationProp<Record<string, object | undefined>>>();
  const [slid] = useState(() => {
    let done = false;
    return {
      subscribe: (notify: () => void) =>
        navigation.addListener('transitionEnd', ({ data }) => {
          if (data.closing || done) return;
          done = true;
          notify();
        }),
      get: () => done,
    };
  });
  return useSyncExternalStore(slid.subscribe, slid.get);
}
