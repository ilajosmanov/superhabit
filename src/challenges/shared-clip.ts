import Constants from 'expo-constants';
import { File } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { AccessibilityInfo } from 'react-native';
import { isInstalled, shareToReel, shareToStory } from 'reprepgo-instagram-share';
import { assertEvent, assign, fromCallback, fromPromise, setup } from 'xstate';

import { makeShareCopy, type CopyOptions } from './share-copy';
import { fit, needsCopy, type ShareTarget } from './share-targets';

type Share = {
  type: 'share';
  path: string;
  /** The take's length as the replay knows it; 0 before it loaded. */
  seconds: number;
  /** Free: the copy carries the mark. */
  marked: boolean;
  target: ShareTarget;
};
type Made = { type: 'progress'; done: number } | { type: 'made'; uri: string } | { type: 'failed' };
/** Why the last share went nowhere: the copy failed, or the take is no longer on the phone. */
export type ShareProblem = 'make' | 'gone';

/** Meta's App ID for this app (`extra.metaAppId`, app.config.ts); Instagram refuses a share without it. */
const META_APP_ID: string = Constants.expoConfig?.extra?.metaAppId ?? '';

// Queued: said right after the press, VoiceOver drops it while it reads the button out.
const announce = (message: string) =>
  AccessibilityInfo.announceForAccessibilityWithOptions(message, { queue: true });

const make = fromCallback<Made, { path: string } & CopyOptions>(({ input, sendBack }) => {
  const abort = new AbortController();
  // Whole percents only: the library reports every frame, and each report re-renders the viewer.
  let shown = 0;
  const report = (done: number) => {
    const percent = Math.floor(done * 100) / 100;
    if (percent > shown) sendBack({ type: 'progress', done: (shown = percent) });
  };
  const { path, ...options } = input;
  makeShareCopy(path, options, abort.signal, report).then(
    (uri) => sendBack({ type: 'made', uri }),
    (error: unknown) => {
      if (abort.signal.aborted) return;
      console.warn('[share] could not make a copy of a set', error);
      sendBack({ type: 'failed' });
    },
  );
  return () => abort.abort();
});

/** Instagram's editor for `target`, or why it didn't open. */
async function toInstagram(uri: string, target: 'story' | 'reel') {
  if (!META_APP_ID)
    console.warn('[share] no Meta App ID (extra.metaAppId): Instagram will refuse it');
  const options = { appId: META_APP_ID };
  try {
    return await (target === 'story' ? shareToStory(uri, options) : shareToReel(uri, options));
  } catch (error) {
    console.warn('[share] Instagram did not open', error);
    return 'failed';
  }
}

/** The file goes to Instagram, or to the system share sheet: for More…, and whenever Instagram can't take it. */
const send = fromPromise<void, { uri: string; target: ShareTarget }>(
  async ({ input: { uri, target } }) => {
    if (target !== 'more') {
      const result = await toInstagram(uri, target);
      if (result === 'opened') return;
      console.warn(`[share] Instagram ${result}, so the share sheet instead`);
    }
    if (!(await Sharing.isAvailableAsync())) return;
    await Sharing.shareAsync(uri, {
      mimeType: uri.endsWith('.mov') ? 'video/quicktime' : 'video/mp4',
      dialogTitle: 'Send this set',
    });
  },
);

const instagram = fromPromise<boolean>(() => isInstalled());

/**
 * Sending one take of a set from the replay, to an Instagram Story or Reel or the share sheet. A copy is
 * made first (`making`, with its progress) when the user is free (it carries the RepRepGo mark) or the
 * target takes less than the whole take (its last 20 s for a Story, 60 s for a Reel); otherwise the file
 * itself goes. Stopping the machine (the viewer closing) cancels a make. `instagram`: whether to offer it.
 */
// Positional generics (no type assertions allowed): context, events, actors.
export const shareClip = setup<
  { done: number; problem: ShareProblem | null; target: ShareTarget; instagram: boolean },
  Share | Made,
  { make: typeof make; send: typeof send; instagram: typeof instagram }
>({ actors: { make, send, instagram } }).createMachine({
  context: { done: 0, problem: null, target: 'more', instagram: false },
  // Asked once per viewer: Instagram is rarely installed while one is open, and the share falls back if it went.
  invoke: {
    src: 'instagram',
    onDone: { actions: assign({ instagram: ({ event }) => event.output }) },
  },
  initial: 'idle',
  states: {
    idle: {
      on: {
        share: [
          {
            // Deleted by the 30-day sweep while the viewer was open.
            guard: ({ event }) => !new File(event.path).exists,
            actions: [
              assign({ problem: 'gone' }),
              () => announce('This video is no longer on your phone.'),
            ],
          },
          {
            guard: ({ event }) => needsCopy(fit(event.target, event.seconds), event.marked),
            target: 'making',
            actions: [
              assign({ done: 0, problem: null, target: ({ event }) => event.target }),
              () => announce('Making the video'),
            ],
          },
          {
            // A Reel under 3 s is refused here too, though the menu already turns it off.
            guard: ({ event }) => fit(event.target, event.seconds).ok,
            target: 'sending',
            actions: assign({ problem: null, target: ({ event }) => event.target }),
          },
        ],
      },
    },
    making: {
      invoke: {
        src: 'make',
        input: ({ event }) => {
          assertEvent(event, 'share');
          const fitted = fit(event.target, event.seconds);
          return {
            path: event.path,
            mark: event.marked,
            keep: fitted.ok ? fitted.keep : undefined,
          };
        },
      },
      on: {
        progress: { actions: assign({ done: ({ event }) => event.done }) },
        made: 'sending',
        failed: {
          target: 'idle',
          actions: [
            assign({ problem: 'make' }),
            () => announce("Couldn't make the video. Try again."),
          ],
        },
      },
    },
    sending: {
      invoke: {
        src: 'send',
        // The made file, or the take itself when it goes as filmed.
        input: ({ context, event }) => {
          assertEvent(event, ['share', 'made']);
          return { uri: event.type === 'made' ? event.uri : event.path, target: context.target };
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
