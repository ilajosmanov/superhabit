import * as Sharing from 'expo-sharing';
import { AccessibilityInfo } from 'react-native';
import { assertEvent, assign, fromCallback, fromPromise, setup } from 'xstate';

import { makeMarked } from './marked-clip';

type Made = { type: 'progress'; done: number } | { type: 'made'; uri: string } | { type: 'failed' };

// Queued: said right after the press, VoiceOver drops it while it reads the button out.
const announce = (message: string) =>
  AccessibilityInfo.announceForAccessibilityWithOptions(message, { queue: true });

const make = fromCallback<Made, string>(({ input: path, sendBack }) => {
  const abort = new AbortController();
  // Whole percents only: the library reports every frame, and each report re-renders the viewer.
  let shown = 0;
  const report = (done: number) => {
    const percent = Math.floor(done * 100) / 100;
    if (percent > shown) sendBack({ type: 'progress', done: (shown = percent) });
  };
  makeMarked(path, abort.signal, report).then(
    (uri) => sendBack({ type: 'made', uri }),
    (error: unknown) => {
      if (abort.signal.aborted) return;
      console.warn('[share] could not mark a set', error);
      sendBack({ type: 'failed' });
    },
  );
  return () => abort.abort();
});
const send = fromPromise<void, string>(async ({ input: uri }) => {
  if (!(await Sharing.isAvailableAsync())) return;
  await Sharing.shareAsync(uri, {
    mimeType: uri.endsWith('.mov') ? 'video/quicktime' : 'video/mp4',
    dialogTitle: 'Send this set',
  });
});

/**
 * Sending one take of a set from the replay. Free: the take is made again with the RepRepGo mark burned in
 * (`making`, with its progress), then shared. Paid: the file itself is shared. Stopping the machine (the
 * viewer closing) cancels a make.
 */
// Positional generics (no type assertions allowed): context, events, actors.
export const shareClip = setup<
  { done: number; failed: boolean },
  { type: 'share'; path: string; marked: boolean } | Made,
  { make: typeof make; send: typeof send }
>({ actors: { make, send } }).createMachine({
  context: { done: 0, failed: false },
  initial: 'idle',
  states: {
    idle: {
      on: {
        share: [
          {
            guard: ({ event }) => event.marked,
            target: 'making',
            actions: [assign({ done: 0, failed: false }), () => announce('Making the video')],
          },
          { target: 'sending', actions: assign({ failed: false }) },
        ],
      },
    },
    making: {
      invoke: {
        src: 'make',
        input: ({ event }) => {
          assertEvent(event, 'share');
          return event.path;
        },
      },
      on: {
        progress: { actions: assign({ done: ({ event }) => event.done }) },
        made: 'sending',
        failed: {
          target: 'idle',
          actions: [
            assign({ failed: true }),
            () => announce("Couldn't make the video. Try again."),
          ],
        },
      },
    },
    sending: {
      invoke: {
        src: 'send',
        // The made file, or the take itself when it goes unmarked.
        input: ({ event }) => {
          assertEvent(event, ['share', 'made']);
          return event.type === 'made' ? event.uri : event.path;
        },
        onDone: 'idle',
        onError: {
          target: 'idle',
          actions: ({ event }) => console.warn('[share] could not share a set', event.error),
        },
      },
    },
  },
});
