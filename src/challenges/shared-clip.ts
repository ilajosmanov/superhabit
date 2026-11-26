import Constants from 'expo-constants';
import { File } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { AccessibilityInfo } from 'react-native';
import { isInstalled, shareToReel, shareToStory } from 'reprepgo-instagram-share';
import { assign, fromPromise, setup } from 'xstate';

import { makeSticker, type CardStats } from './share-card';
import { isCloud, NoRoom, shareableCopy } from '@/account/cloud-video';
import type { ShareTarget } from './share-targets';
import { warn } from '@/lib/log';

type Share = { type: 'share'; path: string; target: ShareTarget; stats: CardStats };
type Request = Omit<Share, 'type'>;
type Made = { uri: string; sticker?: string };
export type ShareProblem = 'make' | 'gone' | 'download' | 'space';
type Problem = { kind: ShareProblem; path: string };

const META_APP_ID: string = Constants.expoConfig?.extra?.metaAppId ?? '';

const announce = (message: string) =>
  AccessibilityInfo.announceForAccessibilityWithOptions(message, { queue: true });

class NotDownloaded extends Error {
  override name = 'NotDownloaded';
}

const kindOf = (error: unknown): ShareProblem =>
  error instanceof NoRoom ? 'space' : error instanceof NotDownloaded ? 'download' : 'make';

const ANNOUNCED: Record<ShareProblem, string> = {
  gone: 'This video is no longer on your phone.',
  make: "Couldn't make the card. Try again.",
  download: "Couldn't get this video. Check your connection and try again.",
  space:
    'Your phone is out of space, so this video could not be shared. Free up some space and try again.',
};

const make = fromPromise<Made, Request>(async ({ input: { path, target, stats } }) => {
  const uri = await shareableCopy(path).catch((error: unknown) => {
    throw error instanceof NoRoom ? error : new NotDownloaded(String(error));
  });
  return target === 'more' ? { uri } : { uri, sticker: await makeSticker(stats) };
});

async function toInstagram(uri: string, target: 'story' | 'reel', sticker: string | undefined) {
  const options = { appId: META_APP_ID, stickerUri: sticker };
  try {
    return await (target === 'story' ? shareToStory(uri, options) : shareToReel(uri, options));
  } catch (error) {
    warn('share', 'Instagram did not open', error);
    return 'failed';
  }
}

const send = fromPromise<void, Made & { target: ShareTarget }>(
  async ({ input: { uri, sticker, target } }) => {
    if (target !== 'more') {
      const result = await toInstagram(uri, target, sticker);
      if (result === 'opened') return;
      warn('share', 'Instagram not used, so the share sheet instead', undefined, { result });
    }
    if (!(await Sharing.isAvailableAsync())) return;
    await Sharing.shareAsync(uri, {
      mimeType: uri.endsWith('.mov') ? 'video/quicktime' : 'video/mp4',
      dialogTitle: 'Send this set',
    });
  },
);

const instagram = fromPromise<boolean>(() => isInstalled());

type Context = {
  instagram: boolean | null;
  problem: Problem | null;
  request: Request | null;
  made: Made | null;
};

function need<T>(value: T | null, step: string): T {
  if (value === null) throw new Error(`${step} without its share`);
  return value;
}

export const shareClip = setup<
  Context,
  Share,
  { make: typeof make; send: typeof send; instagram: typeof instagram }
>({ actors: { make, send, instagram } }).createMachine({
  context: { instagram: null, problem: null, request: null, made: null },
  invoke: {
    src: 'instagram',
    onDone: { actions: assign({ instagram: ({ event }) => event.output }) },
    onError: {
      actions: ({ event }) => warn('share', 'could not tell if Instagram is here', event.error),
    },
  },
  initial: 'idle',
  states: {
    idle: {
      entry: assign({ request: null, made: null }),
      on: {
        share: [
          {
            guard: ({ event }) => !isCloud(event.path) && !new File(event.path).exists,
            actions: [
              assign({ problem: ({ event }) => ({ kind: 'gone', path: event.path }) }),
              () => announce(ANNOUNCED.gone),
            ],
          },
          {
            target: 'making',
            actions: assign(({ event }) => {
              const { type: _, ...request } = event;
              return { request, problem: null };
            }),
          },
        ],
      },
    },
    making: {
      invoke: {
        src: 'make',
        input: ({ context }) => need(context.request, 'making'),
        onDone: { target: 'sending', actions: assign({ made: ({ event }) => event.output }) },
        onError: {
          target: 'idle',
          actions: [
            ({ event }) => warn('share', 'could not make the share', event.error),
            assign({
              problem: ({ context, event }) =>
                context.request && { kind: kindOf(event.error), path: context.request.path },
            }),
            ({ event }) => announce(ANNOUNCED[kindOf(event.error)]),
          ],
        },
      },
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
          actions: ({ event }) => warn('share', 'could not share a set', event.error),
        },
      },
    },
  },
});
