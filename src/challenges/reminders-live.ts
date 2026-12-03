import {
  addNotificationResponseReceivedListener,
  cancelScheduledNotificationAsync,
  clearLastNotificationResponse,
  getAllScheduledNotificationsAsync,
  getLastNotificationResponse,
  scheduleNotificationAsync,
  SchedulableTriggerInputTypes,
  setNotificationHandler,
  type NotificationRequest,
  type NotificationResponse,
} from 'expo-notifications';
import type { Href, ImperativeRouter } from 'expo-router';
import { fromCallback, type ActorRefFrom } from 'xstate';

import type { librarySnapshot } from './library-snapshot';
import type { Library } from './library-view';
import { makeChannels, mayNotify, onAnswered } from './notifications';
import { remindersOf, type Reminder } from './reminders';
import { onReplan } from './replans';
import { everyMinute } from '@/components/today';
import { today, type Day } from '@/lib/day';
import { warn } from '@/lib/log';
import { oneAtATime } from '@/lib/one-at-a-time';

const HIDDEN = {
  shouldShowBanner: false,
  shouldShowList: false,
  shouldPlaySound: false,
  shouldSetBadge: false,
};

const SOON = 5_000;

const turn = oneAtATime();

const unchanged = ({ title, body, url, at }: Reminder, { content }: NotificationRequest) =>
  content.title === title &&
  content.body === body &&
  content.data?.url === url &&
  content.data?.at === at;

const dueSoon = (at: unknown) => typeof at === 'number' && at <= Date.now() + SOON;

async function reconcile(wanted: readonly Reminder[], stopped: () => boolean) {
  const kept = new Set<string>();
  for (const request of await getAllScheduledNotificationsAsync()) {
    const reminder = wanted.find(({ id }) => id === request.identifier);
    if (reminder && (unchanged(reminder, request) || dueSoon(request.content.data?.at))) {
      kept.add(reminder.id);
      continue;
    }
    if (stopped()) return;
    await cancelScheduledNotificationAsync(request.identifier);
  }
  for (const { id, at, channel, title, body, url } of wanted) {
    if (kept.has(id) || dueSoon(at)) continue;
    if (stopped()) return;
    await scheduleNotificationAsync({
      identifier: id,
      content: { title, body, data: { url, at } },
      trigger: { type: SchedulableTriggerInputTypes.DATE, date: at, channelId: channel },
    }).catch(async (error: unknown) => {
      warn('reminders', 'one not scheduled', error, { channel });
      await cancelScheduledNotificationAsync(id).catch((failed: unknown) =>
        warn('reminders', 'unscheduled one not cancelled', failed, { channel }),
      );
    });
  }
}

const isPath = (url: unknown): url is Href => typeof url === 'string' && url.startsWith('/');

const WORKOUT = 'workout/[id]';

const hasOpenWorkout = (library: Library) =>
  library.workouts.some(({ status }) => status === 'open');

const onlyOpenWorkouts = (was: Library, now: Library) =>
  was.runs === now.runs &&
  was.challenges === now.challenges &&
  was.versions === now.versions &&
  was.workouts.length === now.workouts.length &&
  now.workouts.every((workout, at) => workout.status === 'open' || workout === was.workouts[at]);

const opened = new Set<string>();

export const keepReminders = fromCallback<
  { type: 'ready' },
  {
    snapshot: ActorRefFrom<typeof librarySnapshot>;
    arenaEnds: () => ReadonlyMap<string, Day>;
    router: Pick<ImperativeRouter, 'navigate' | 'dismissTo' | 'canDismiss'>;
    navigation: { getCurrentRoute: () => { name: string } | undefined };
  }
>(({ input: { snapshot, arenaEnds, router, navigation }, receive }) => {
  setNotificationHandler({ handleNotification: async () => HIDDEN });
  let stopped = false;
  let ready = false;
  let library: Library | null = null;

  const replan = () =>
    void turn(async () => {
      if (stopped || !library) return;
      const wanted = remindersOf(library, new Date(), arenaEnds());
      if (!(await mayNotify()) || stopped) return;
      await makeChannels();
      await reconcile(wanted, () => stopped);
    }).catch((error: unknown) => warn('reminders', 'not scheduled', error));

  const open = ({ notification }: NotificationResponse) => {
    const tap = `${notification.request.identifier}@${notification.date}`;
    if (opened.has(tap)) return;
    opened.add(tap);
    clearLastNotificationResponse();
    if (navigation.getCurrentRoute()?.name === WORKOUT) return;
    const url = notification.request.content.data?.url;
    if (url === '/' && router.canDismiss()) router.dismissTo('/');
    else if (isPath(url)) router.navigate(url);
  };

  receive(() => {
    if (ready) return;
    ready = true;
    const launching = getLastNotificationResponse();
    if (launching) open(launching);
  });

  const read = (value: Library | null) => {
    if (value === library) return;
    const was = library;
    library = value;
    if (value && !(was && hasOpenWorkout(value) && onlyOpenWorkouts(was, value))) replan();
  };

  const tapped = addNotificationResponseReceivedListener((response) => {
    if (ready) open(response);
  });
  const answered = onAnswered(replan);
  const arenasRead = onReplan(replan);
  const watched = snapshot.subscribe(({ context }) => read(context.value));
  read(snapshot.getSnapshot().context.value);
  let day = today();
  const ticking = everyMinute((_, fresh) => {
    if (!fresh && today() === day) return;
    day = today();
    replan();
  });
  return () => {
    stopped = true;
    tapped.remove();
    answered();
    arenasRead();
    watched.unsubscribe();
    ticking();
    setNotificationHandler(null);
  };
});
