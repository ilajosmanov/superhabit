import Constants from 'expo-constants';
import { File } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { AccessibilityInfo } from 'react-native';
import { isInstalled, shareToReel, shareToStory } from 'reprepgo-instagram-share';
import { assign, fromCallback, fromPromise, setup } from 'xstate';

import type { CardPlace } from './card-place';
import { countText, loadLiveCount, type LiveCount, type SetGot } from './live-count';
import { makeLivePreview, makeSticker, type CardStats } from './share-card';
import { makeShareCopy, measure, type CopyOptions } from './share-copy';
import { fit, needsCopy, type ShareTarget } from './share-targets';
import { appAway, type AwayEvent } from '@/workout/session/app-away';

type Share = {
  type: 'share';
  path: string;
  seconds: number;
  marked: boolean;
  target: ShareTarget;
  stats: CardStats;
  got: SetGot;
};
type Request = Omit<Share, 'type'>;
type Placed = { type: 'place'; place: CardPlace | null } | { type: 'cancel' };
export type Placing = {
  take: string;
  live: LiveCount;
  card: { uri: string; aspect: number; natural: number };
  video: { width: number; height: number };
  target: 'story' | 'reel';
};
type Made =
  | { type: 'copying' }
  | { type: 'progress'; done: number }
  | { type: 'made'; uri: string; sticker?: string }
  | { type: 'failed' };
type Problem = { kind: 'make' | 'gone'; path: string };

const META_APP_ID: string = Constants.expoConfig?.extra?.metaAppId ?? '';

const announce = (message: string) =>
  AccessibilityInfo.announceForAccessibilityWithOptions(message, { queue: true });

async function liveCountOf(path: string, got: SetGot) {
  try {
    const live = await loadLiveCount(path, got);
    if (!live) console.warn('[share] no live count for this take: the card goes as a sticker');
    return live;
  } catch (error) {
    console.warn('[share] could not read the set for its live count', error);
    return null;
  }
}

const ready = fromPromise<Placing | null, Request>(async ({ input, signal }) => {
  const { path, got, stats, target } = input;
  if (target === 'more') throw new Error('no live card for the share sheet');
  const live = await liveCountOf(path, got);
  if (!live) return null;
  const end = live.value.at(-1) ?? 0;
  const full = stats.goal === undefined ? end : stats.goal * (live.hold ? 1000 : 1);
  const [video, card] = await Promise.all([
    measure(path, signal),
    makeLivePreview(stats, countText(live.hold, end), full > 0 ? end / full : 1),
  ]);
  return { take: path, live, card, video: { width: video.width, height: video.height }, target };
});

type LiveCard = { count: LiveCount; place: CardPlace };

async function prepare(
  { path, target, marked, stats }: Request,
  card: LiveCard | 'none' | null,
  signal: AbortSignal,
  report: (done: number) => void,
  copying: () => void,
) {
  const copy = (options: CopyOptions) => {
    copying();
    return makeShareCopy(path, options, signal, report);
  };
  if (target === 'more') {
    if (!marked) return { uri: path };
    return { uri: await copy({ mark: true, card: { stats, named: true } }) };
  }
  const fitted = fit(target, (await measure(path, signal)).duration);
  if (!fitted.ok) throw new Error(`the take does not fit Instagram's ${target}: ${fitted.note}`);
  const { keep } = fitted;
  if (card === 'none')
    return { uri: keep === undefined ? path : await copy({ mark: false, keep }) };
  if (card)
    return { uri: await copy({ mark: false, keep, card: { stats, named: true, live: card } }) };
  const sticker = await makeSticker(stats);
  signal.throwIfAborted();
  const uri = needsCopy(fitted, marked) ? await copy({ mark: marked, keep }) : path;
  return { uri, sticker };
}

type MakeInput = Request & { card: LiveCard | 'none' | null };
const make = fromCallback<Made, MakeInput>(({ input: { card, ...request }, sendBack }) => {
  const abort = new AbortController();
  let shown = 0;
  const report = (done: number) => {
    const percent = Math.floor(done * 100) / 100;
    if (percent > shown) sendBack({ type: 'progress', done: (shown = percent) });
  };
  const copying = () => sendBack({ type: 'copying' });
  prepare(request, card, abort.signal, report, copying).then(
    (made) => sendBack({ type: 'made', ...made }),
    (error: unknown) => {
      if (abort.signal.aborted) return;
      console.warn('[share] could not make the video or its card', error);
      sendBack({ type: 'failed' });
    },
  );
  return () => abort.abort();
});

async function toInstagram(uri: string, target: 'story' | 'reel', sticker: string | undefined) {
  const options = { appId: META_APP_ID, stickerUri: sticker };
  try {
    return await (target === 'story' ? shareToStory(uri, options) : shareToReel(uri, options));
  } catch (error) {
    console.warn('[share] Instagram did not open', error);
    return 'failed';
  }
}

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

function started(event: Share) {
  const { type: _, ...request } = event;
  return {
    done: 0,
    problem: null,
    copying: false,
    target: request.target,
    request,
    placing: null,
    card: null,
  };
}

export const shareClip = setup<
  {
    done: number;
    copying: boolean;
    problem: Problem | null;
    target: ShareTarget;
    instagram: boolean;
    request: Request | null;
    placing: Placing | null;
    card: LiveCard | 'none' | null;
    away: boolean;
    made: { uri: string; sticker?: string } | null;
  },
  Share | Placed | Made | AwayEvent,
  {
    make: typeof make;
    send: typeof send;
    instagram: typeof instagram;
    ready: typeof ready;
    away: typeof appAway;
  }
>({ actors: { make, send, instagram, ready, away: appAway } }).createMachine({
  context: {
    done: 0,
    copying: false,
    problem: null,
    target: 'more',
    instagram: false,
    request: null,
    placing: null,
    card: null,
    away: false,
    made: null,
  },
  invoke: [
    {
      src: 'instagram',
      onDone: { actions: assign({ instagram: ({ event }) => event.output }) },
    },
    { src: 'away' },
  ],
  on: {
    away: { actions: assign({ away: true }) },
    back: { actions: assign({ away: false }) },
  },
  initial: 'idle',
  states: {
    idle: {
      on: {
        share: [
          {
            guard: ({ event }) => !new File(event.path).exists,
            actions: [
              assign({ problem: ({ event }) => ({ kind: 'gone', path: event.path }) }),
              () => announce('This video is no longer on your phone.'),
            ],
          },
          {
            guard: ({ event }) =>
              fit(event.target, event.seconds).ok && (event.marked || event.target === 'more'),
            target: 'making',
            actions: assign(({ event }) => started(event)),
          },
          {
            guard: ({ event }) => fit(event.target, event.seconds).ok,
            target: 'reading',
            actions: assign(({ event }) => started(event)),
          },
        ],
      },
    },
    reading: {
      invoke: {
        src: 'ready',
        input: ({ context }) => {
          if (!context.request) throw new Error('reading without a share');
          return context.request;
        },
        onDone: [
          {
            guard: ({ event }) => event.output !== null,
            target: 'placing',
            actions: assign({ placing: ({ event }) => event.output }),
          },
          { target: 'making' },
        ],
        onError: {
          target: 'making',
          actions: ({ event }) =>
            console.warn('[share] could not ready the live card', event.error),
        },
      },
    },
    placing: {
      on: {
        place: {
          target: 'making',
          actions: assign({
            card: ({ context, event }) =>
              event.place && context.placing
                ? { count: context.placing.live, place: event.place }
                : 'none',
          }),
        },
        cancel: { target: 'idle', actions: assign({ placing: null, request: null }) },
      },
    },
    making: {
      invoke: {
        src: 'make',
        input: ({ context: { request, card } }) => {
          if (!request) throw new Error('making without a share');
          return { ...request, card };
        },
      },
      on: {
        copying: {
          actions: [assign({ copying: true }), () => announce('Making the video')],
        },
        progress: { actions: assign({ done: ({ event }) => event.done }) },
        made: [
          {
            guard: ({ context }) => context.away,
            target: 'held',
            actions: assign({ placing: null, made: ({ event }) => event }),
          },
          { target: 'sending', actions: assign({ placing: null, made: ({ event }) => event }) },
        ],
        cancel: { target: 'idle', actions: assign({ placing: null, request: null }) },
        failed: {
          target: 'idle',
          actions: [
            assign({
              problem: ({ context }) =>
                context.request && { kind: 'make', path: context.request.path },
            }),
            () => announce("Couldn't make the video. Try again."),
          ],
        },
      },
    },
    held: {
      on: { back: { target: 'sending', actions: assign({ away: false }) } },
    },
    sending: {
      invoke: {
        src: 'send',
        input: ({ context: { made, target } }) => {
          if (!made) throw new Error('sending nothing');
          return { uri: made.uri, sticker: made.sticker, target };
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
