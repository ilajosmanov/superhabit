import Constants from 'expo-constants';
import { File } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { AccessibilityInfo } from 'react-native';
import { isInstalled, shareToReel, shareToStory } from 'reprepgo-instagram-share';
import { assign, fromCallback, fromPromise, setup } from 'xstate';

import type { CardPlace } from './card-place';
import { countText, loadLiveCount, type LiveCount, type SetGot } from './live-count';
import { makeLivePreview, makeSticker, type CardStats } from './share-card';
import { makeShareCopy, measure, type CopyOptions, type Take } from './share-copy';
import { fit, needsCopy, type ShareTarget } from './share-targets';
import { appAway, type AwayEvent } from '@/workout/session/app-away';

type Share = {
  type: 'share';
  path: string;
  marked: boolean;
  target: ShareTarget;
  stats: CardStats;
  got: SetGot;
};
type Request = Omit<Share, 'type'>;
type Placed = { type: 'place'; place: CardPlace } | { type: 'plain' } | { type: 'cancel' };
export type Placing = {
  take: string;
  live: LiveCount;
  card: { uri: string; aspect: number; natural: number };
  video: { width: number; height: number };
  target: 'story' | 'reel';
};
type Card =
  | { kind: 'sticker' }
  | { kind: 'drawn' }
  | { kind: 'plain' }
  | { kind: 'live'; count: LiveCount; place: CardPlace };
type Made =
  | { type: 'copying' }
  | { type: 'progress'; done: number }
  | { type: 'made'; uri: string; sticker?: string }
  | { type: 'failed' };
export type ShareProblem = 'make' | 'gone' | 'short';
type Problem = { kind: ShareProblem; path: string };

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

const ready = fromPromise<Placing | null, { request: Request; take: Take }>(
  async ({ input: { request, take } }) => {
    const { path, got, stats, target } = request;
    if (target === 'more') throw new Error('no live card for the share sheet');
    const live = await liveCountOf(path, got);
    if (!live) return null;
    const end = live.value.at(-1) ?? 0;
    const full = stats.goal === undefined ? end : stats.goal * (live.hold ? 1000 : 1);
    const card = await makeLivePreview(stats, countText(live.hold, end), full > 0 ? end / full : 1);
    return { take: path, live, card, video: { width: take.width, height: take.height }, target };
  },
);

function firstCard({ marked, target }: Request): Card {
  if (target === 'more') return { kind: marked ? 'drawn' : 'plain' };
  return { kind: 'sticker' };
}

async function prepare(
  { path, target, marked, stats }: Request,
  take: Take,
  card: Card,
  signal: AbortSignal,
  report: (done: number) => void,
  copying: () => void,
) {
  const fitted = fit(target, take.duration);
  const keep = fitted.ok ? fitted.keep : undefined;
  const copy = (options: Omit<CopyOptions, 'mark' | 'keep'> = {}) => {
    copying();
    return makeShareCopy(path, take, { mark: marked, keep, ...options }, signal, report);
  };
  const bare = async () => (needsCopy(fitted, marked) ? copy() : path);
  switch (card.kind) {
    case 'plain':
      return { uri: await bare() };
    case 'drawn':
      return { uri: await copy({ card: { stats, named: marked } }) };
    case 'live': {
      const { count, place } = card;
      return { uri: await copy({ card: { stats, named: true, live: { count, place } } }) };
    }
    case 'sticker': {
      const sticker = await makeSticker(stats);
      signal.throwIfAborted();
      return { uri: await bare(), sticker };
    }
  }
}

type MakeInput = { request: Request; take: Take; card: Card };
const make = fromCallback<Made, MakeInput>(({ input: { request, take, card }, sendBack }) => {
  const abort = new AbortController();
  let shown = 0;
  const report = (done: number) => {
    const percent = Math.floor(done * 100) / 100;
    if (percent > shown) sendBack({ type: 'progress', done: (shown = percent) });
  };
  const copying = () => sendBack({ type: 'copying' });
  prepare(request, take, card, abort.signal, report, copying).then(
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

const measuring = fromPromise<Take, string>(({ input, signal }) => measure(input, signal));

type Context = {
  instagram: boolean;
  away: boolean;
  problem: Problem | null;
  request: Request | null;
  take: Take | null;
  card: Card | null;
  placing: Placing | null;
  copying: boolean;
  done: number;
  made: { uri: string; sticker?: string } | null;
};

function need<T>(value: T | null, step: string): T {
  if (value === null) throw new Error(`${step} without its share`);
  return value;
}

export const shareClip = setup<
  Context,
  Share | Placed | Made | AwayEvent,
  {
    make: typeof make;
    send: typeof send;
    instagram: typeof instagram;
    ready: typeof ready;
    measuring: typeof measuring;
    away: typeof appAway;
  }
>({ actors: { make, send, instagram, ready, measuring, away: appAway } }).createMachine({
  context: {
    instagram: false,
    away: false,
    problem: null,
    request: null,
    take: null,
    card: null,
    placing: null,
    copying: false,
    done: 0,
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
      entry: assign({
        request: null,
        take: null,
        card: null,
        placing: null,
        copying: false,
        done: 0,
        made: null,
      }),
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
            target: 'measuring',
            actions: assign(({ event }) => {
              const { type: _, ...request } = event;
              return { request, problem: null };
            }),
          },
        ],
      },
    },
    measuring: {
      invoke: {
        src: 'measuring',
        input: ({ context }) => need(context.request, 'measuring').path,
        onDone: [
          {
            guard: ({ context, event }) =>
              !fit(need(context.request, 'measuring').target, event.output.duration).ok,
            target: 'idle',
            actions: [
              assign({
                problem: ({ context }) =>
                  context.request && { kind: 'short' as const, path: context.request.path },
              }),
              () => announce('A Reel needs at least 3 seconds.'),
            ],
          },
          {
            guard: ({ context }) => {
              const { marked, target } = need(context.request, 'measuring');
              return !marked && target !== 'more';
            },
            target: 'reading',
            actions: assign({ take: ({ event }) => event.output }),
          },
          {
            target: 'making',
            actions: assign({
              take: ({ event }) => event.output,
              card: ({ context }) => firstCard(need(context.request, 'measuring')),
            }),
          },
        ],
        onError: {
          target: 'idle',
          actions: [
            assign({
              problem: ({ context }) =>
                context.request && { kind: 'make' as const, path: context.request.path },
            }),
            () => announce("Couldn't make the video. Try again."),
          ],
        },
      },
    },
    reading: {
      invoke: {
        src: 'ready',
        input: ({ context }) => ({
          request: need(context.request, 'reading'),
          take: need(context.take, 'reading'),
        }),
        onDone: [
          {
            guard: ({ event }) => event.output !== null,
            target: 'placing',
            actions: assign({ placing: ({ event }) => event.output }),
          },
          { target: 'making', actions: assign({ card: { kind: 'sticker' } }) },
        ],
        onError: {
          target: 'making',
          actions: [
            assign({ card: { kind: 'sticker' } }),
            ({ event }) => console.warn('[share] could not ready the live card', event.error),
          ],
        },
      },
    },
    placing: {
      on: {
        place: {
          target: 'making',
          actions: assign({
            card: ({ context, event }) => ({
              kind: 'live',
              count: need(context.placing, 'placing').live,
              place: event.place,
            }),
          }),
        },
        plain: { target: 'making', actions: assign({ card: { kind: 'plain' } }) },
        cancel: 'idle',
      },
    },
    making: {
      invoke: {
        src: 'make',
        input: ({ context }) => ({
          request: need(context.request, 'making'),
          take: need(context.take, 'making'),
          card: need(context.card, 'making'),
        }),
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
        cancel: 'idle',
        failed: {
          target: 'idle',
          actions: [
            assign({
              problem: ({ context }) =>
                context.request && { kind: 'make' as const, path: context.request.path },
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
        input: ({ context }) => ({
          ...need(context.made, 'sending'),
          target: need(context.request, 'sending').target,
        }),
        onDone: 'idle',
        onError: {
          target: 'idle',
          actions: ({ event }) => console.warn('[share] could not share a set', event.error),
        },
      },
    },
  },
});
