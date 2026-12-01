import {
  AndroidImportance,
  getPermissionsAsync,
  requestPermissionsAsync,
  setNotificationChannelAsync,
} from 'expo-notifications';

import { warn } from '@/lib/log';
import { askedToNotify, keepAskedToNotify } from '@/storage/notifications-asked';

export const makeChannels = () =>
  Promise.all([
    setNotificationChannelAsync('reminders', {
      name: 'Workout reminders',
      importance: AndroidImportance.DEFAULT,
    }),
    setNotificationChannelAsync('arenas', {
      name: 'Arena last call',
      importance: AndroidImportance.HIGH,
    }),
  ]);

export const mayNotify = async () => (await getPermissionsAsync()).granted;

const answered = new Set<() => void>();

export function onAnswered(listener: () => void) {
  answered.add(listener);
  return () => {
    answered.delete(listener);
  };
}

let asking = false;

export function askToNotify() {
  if (asking || askedToNotify()) return;
  asking = true;
  void (async () => {
    await makeChannels();
    const { granted, canAskAgain } = await getPermissionsAsync();
    if (granted || !canAskAgain) return;
    await requestPermissionsAsync();
    keepAskedToNotify();
    for (const listener of answered) listener();
  })()
    .catch((error: unknown) => warn('reminders', 'permission not asked', error))
    .finally(() => {
      asking = false;
    });
}
