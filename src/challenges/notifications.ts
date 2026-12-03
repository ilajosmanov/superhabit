import {
  AndroidImportance,
  getPermissionsAsync,
  requestPermissionsAsync,
  setNotificationChannelAsync,
} from 'expo-notifications';
import { AppState, Linking } from 'react-native';
import { assign, fromCallback, setup } from 'xstate';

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

function once(job: () => Promise<void>) {
  if (asking) return;
  asking = true;
  void job()
    .catch((error: unknown) => warn('reminders', 'permission not asked', error))
    .finally(() => {
      asking = false;
    });
}

async function request() {
  await makeChannels();
  await requestPermissionsAsync();
  keepAskedToNotify();
  for (const listener of answered) listener();
}

export function askToNotify() {
  if (askedToNotify()) return;
  once(async () => {
    const { granted, canAskAgain } = await getPermissionsAsync();
    if (!granted && canAskAgain) await request();
  });
}

const willAsk = ({ granted, canAskAgain }: { granted: boolean; canAskAgain: boolean }) =>
  !granted && canAskAgain && !askedToNotify();

export const changeReminders = () =>
  once(async () => {
    if (willAsk(await getPermissionsAsync())) await request();
    else await Linking.openSettings();
  });

type Status = { type: 'status'; on: boolean; asks: boolean };

const watching = fromCallback<Status>(({ sendBack }) => {
  const read = () =>
    void getPermissionsAsync().then(
      (answer) => sendBack({ type: 'status', on: answer.granted, asks: willAsk(answer) }),
      (error: unknown) => warn('reminders', 'permission not read', error),
    );
  read();
  const foreground = AppState.addEventListener('change', (state) => {
    if (state === 'active') read();
  });
  const stopListening = onAnswered(read);
  return () => {
    foreground.remove();
    stopListening();
  };
});

export const remindersStatus = setup<
  { on: boolean | null; asks: boolean },
  Status,
  { watching: typeof watching }
>({ actors: { watching } }).createMachine({
  context: { on: null, asks: false },
  invoke: { src: 'watching' },
  on: {
    status: { actions: assign(({ event }) => ({ on: event.on, asks: event.asks })) },
  },
});
