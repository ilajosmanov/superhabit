import Constants from 'expo-constants';
import { File } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { AccessibilityInfo } from 'react-native';
import { isInstalled, shareToReel, shareToStory } from 'reprepgo-instagram-share';
import { assertEvent, assign, fromCallback, fromPromise, setup } from 'xstate';

import { makeSticker, type CardStats } from './share-card';
import { makeShareCopy } from './share-copy';
import { fit, needsCopy, type ShareTarget } from './share-targets';

type Share = {
  type: 'share';
  path: string;
  /** The take's length as the replay knows it; 0 before it loaded. */
  seconds: number;
  /** Free: the copy carries the mark. */
  marked: boolean;
  target: ShareTarget;
  /** What the set got, for the stats card that goes with it. */
  stats: CardStats;
};
type Made =
  | { type: 'progress'; done: number }
  | { type: 'made'; uri: string; sticker?: string }
  | { type: 'failed' };
/** Why the last share went nowhere: the copy failed, or the take is no longer on the phone. */
export type ShareProblem = 'make' | 'gone';

/** Meta's App ID for this app (`extra.metaAppId`, app.config.ts); Instagram refuses a share without it. */
const META_APP_ID: string = Constants.expoConfig?.extra?.metaAppId ?? '';

// Queued: said right after the press, VoiceOver drops it while it reads the button out.
const announce = (message: string) =>
  AccessibilityInfo.announceForAccessibilityWithOptions(message, { queue: true });

/**
 * What goes: for More…, a copy with the stats card drawn in (our name on it when free, in place of the
 * mark). For Instagram, the card as a sticker the user can move, and the take as filmed, or a copy when
 * it needs the mark (free) or trimming.
 */
async function prepare(
  { path, target, seconds, marked, stats }: Omit<Share, 'type'>,
  signal: AbortSignal,
  report: (done: number) => void,
) {
  if (target === 'more') {
    const card = { stats, named: marked };
    return { uri: await makeShareCopy(path, { mark: false, card }, signal, report) };
  }
  const sticker = await makeSticker(stats);
  signal.throwIfAborted();
  const fitted = fit(target, seconds);
  const uri = needsCopy(fitted, marked)
    ? await makeShareCopy(
        path,
        { mark: marked, keep: fitted.ok ? fitted.keep : undefined },
        signal,
        report,
      )
    : path;
  return { uri, sticker };
}

/** Whether a share makes a new video, which takes a while: announced, with its progress. */
const copies = ({ target, seconds, marked }: Share) =>
  target === 'more' || needsCopy(fit(target, seconds), marked);

const make = fromCallback<Made, Omit<Share, 'type'>>(({ input, sendBack }) => {
  const abort = new AbortController();
  // Whole percents only: the library reports every frame, and each report re-renders the viewer.
  let shown = 0;
  const report = (done: number) => {
    const percent = Math.floor(done * 100) / 100;
    if (percent > shown) sendBack({ type: 'progress', done: (shown = percent) });
  };
  prepare(input, abort.signal, report).then(
    (made) => sendBack({ type: 'made', ...made }),
    (error: unknown) => {
      if (abort.signal.aborted) return;
      console.warn('[share] could not make the video or its card', error);
      sendBack({ type: 'failed' });
    },
  );
  return () => abort.abort();
});

/** Instagram's editor for `target`, with the sticker over the video, or why it didn't open. */
async function toInstagram(uri: string, target: 'story' | 'reel', sticker: string | undefined) {
  if (!META_APP_ID)
    console.warn('[share] no Meta App ID (extra.metaAppId): Instagram will refuse it');
  const options = { appId: META_APP_ID, stickerUri: sticker };
  try {
    return await (target === 'story' ? shareToStory(uri, options) : shareToReel(uri, options));
  } catch (error) {
    console.warn('[share] Instagram did not open', error);
    return 'failed';
  }
}

/** The file goes to Instagram, or to the system share sheet: for More…, and whenever Instagram can't take it. */
const send = fromPromise<void, { uri: string; sticker?: string; target: ShareTarget }>(
  async ({ input: { uri, sticker, target } }) => {
    if (target !== 'more') {
      const result = await toInstagram(uri, target, sticker);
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
 * Sending one take of a set from the replay, with its stats card, to an Instagram Story or Reel (the card
 * as a sticker) or the share sheet (the card drawn into a copy). For Instagram a copy is made too when the
 * user is free (it carries the RepRepGo mark) or the target takes less than the whole take (its last 20 s
 * for a Story, 60 s for a Reel); otherwise the file itself goes. `making` holds the copy's progress.
 * Stopping the machine (the viewer closing) cancels a make. `instagram`: whether to offer it.
 */
// Positional generics (no type assertions allowed): context, events, actors.
export const shareClip = setup<
  {
    done: number;
    /** A new video is being made: the sticker alone is quick, and shown nothing for. */
    copying: boolean;
    problem: ShareProblem | null;
    target: ShareTarget;
    instagram: boolean;
  },
  Share | Made,
  { make: typeof make; send: typeof send; instagram: typeof instagram }
>({ actors: { make, send, instagram } }).createMachine({
  context: { done: 0, copying: false, problem: null, target: 'more', instagram: false },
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
            // A Reel under 3 s is refused here too, though the menu already turns it off.
            guard: ({ event }) => fit(event.target, event.seconds).ok,
            target: 'making',
            actions: [
              assign({
                done: 0,
                problem: null,
                target: ({ event }) => event.target,
                copying: ({ event }) => copies(event),
              }),
              ({ event }) => {
                if (copies(event)) announce('Making the video');
              },
            ],
          },
        ],
      },
    },
    making: {
      invoke: {
        src: 'make',
        input: ({ event }) => {
          assertEvent(event, 'share');
          const { path, seconds, marked, target, stats } = event;
          return { path, seconds, marked, target, stats };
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
        // The made file, or the take itself when it goes as filmed, and the sticker.
        input: ({ context, event }) => {
          assertEvent(event, 'made');
          return { uri: event.uri, sticker: event.sticker, target: context.target };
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
