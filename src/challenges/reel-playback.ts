import type { VideoPlayer } from 'expo-video';
import { assign, enqueueActions, fromCallback, not, setup } from 'xstate';

import { after, type Clip, type Spot } from './reel';
import { appAway, type AwayEvent } from '@/workout/session/app-away';

type Player = Pick<
  VideoPlayer,
  | 'duration'
  | 'currentTime'
  | 'status'
  | 'play'
  | 'pause'
  | 'seekBy'
  | 'replaceAsync'
  | 'addListener'
>;

type Events =
  | { type: 'go'; to: Spot; along: number }
  | { type: 'ended'; i: number }
  | { type: 'loaded'; i: number; duration: number }
  | { type: 'played'; i: number; currentTime: number }
  | { type: 'failed'; i: number }
  | AwayEvent;

type Input = {
  clips: readonly Clip[];
  players: readonly [Player, Player];
  start: Spot;
  onProgress: (along: number, glide: boolean) => void;
  onUnavailable: (at: Spot) => void;
};

type Context = Omit<Input, 'start'> & {
  spot: Spot;
  front: number;
  into: number;
  broken: readonly boolean[];
  skipped: number;
};

const same = (a: Spot, b: Spot) => a.clip === b.clip && a.part === b.part;
const uri = (clips: readonly Clip[], { clip, part }: Spot) => clips[clip].takes[part];
export function openReel(clips: readonly Clip[], start: Spot) {
  return { clips, start, first: uri(clips, start), next: uri(clips, after(clips, start)) };
}

const share = (clips: readonly Clip[], at: Spot, along: number) =>
  (at.part + along) / clips[at.clip].takes.length;
const missing = ({ broken, front }: Context, event: Events) =>
  (event.type === 'failed' ? 1 : 0) + (broken[1 - front] ? 1 : 0);

function load({ clips, players, front }: Context, to: Spot) {
  void players[front].replaceAsync(uri(clips, to));
  players[front].play();
  void players[1 - front].replaceAsync(uri(clips, after(clips, to)));
}

const listen = fromCallback<Events, readonly Player[], Events>(({ input: players, sendBack }) => {
  const subscriptions = players.flatMap((player, i) => [
    player.addListener('playToEnd', () => sendBack({ type: 'ended', i })),
    player.addListener('sourceLoad', ({ duration }) => sendBack({ type: 'loaded', i, duration })),
    player.addListener('timeUpdate', ({ currentTime }) =>
      sendBack({ type: 'played', i, currentTime }),
    ),
    player.addListener('statusChange', ({ status }) => {
      if (status === 'error') sendBack({ type: 'failed', i });
    }),
  ]);
  players.forEach((player, i) => {
    if (player.status === 'error') sendBack({ type: 'failed', i });
  });
  return () => subscriptions.forEach((subscription) => subscription.remove());
});

export const reelPlayback = setup<
  Context,
  Events,
  { listen: typeof listen; away: typeof appAway },
  {},
  {
    advance: undefined;
    jump: undefined;
    passOver: undefined;
    mark: undefined;
    count: undefined;
    loadedOne: undefined;
    giveUp: undefined;
    seek: undefined;
    seekInto: undefined;
    went: undefined;
    played: undefined;
    resume: undefined;
  },
  {
    front: undefined;
    here: undefined;
    onward: undefined;
    nextBroken: undefined;
    spent: undefined;
  },
  never,
  string,
  Input
>({
  actors: { listen, away: appAway },
  guards: {
    front: ({ context, event }) => 'i' in event && event.i === context.front,
    here: ({ context, event }) => event.type === 'go' && same(event.to, context.spot),
    onward: ({ context, event }) =>
      event.type === 'go' &&
      event.along === 0 &&
      !context.broken[1 - context.front] &&
      same(event.to, after(context.clips, context.spot)),
    nextBroken: ({ context }) => context.broken[1 - context.front],
    spent: ({ context, event }) =>
      context.skipped + missing(context, event) >
      context.clips.reduce((n, clip) => n + clip.takes.length, 0),
  },
  actions: {
    advance: enqueueActions(
      ({ context: { clips, players, spot, front, broken, onProgress }, enqueue }) => {
        const next = after(clips, spot);
        enqueue(() => {
          players[1 - front].play();
          players[front].pause();
          onProgress(share(clips, next, 0), false);
          void players[front].replaceAsync(uri(clips, after(clips, next)));
        });
        enqueue.assign({
          spot: next,
          front: 1 - front,
          broken: [0, 1].map((i) => i !== front && broken[i]),
        });
      },
    ),
    jump: enqueueActions(({ context, event, enqueue }) => {
      if (event.type !== 'go') return;
      enqueue(() => load(context, event.to));
      enqueue.assign({ spot: event.to, into: event.along, broken: [false, false] });
    }),
    passOver: enqueueActions(({ context, event, enqueue }) => {
      const to = after(context.clips, after(context.clips, context.spot));
      enqueue(() => {
        console.warn('[reel] a file is missing');
        load(context, to);
        context.onProgress(share(context.clips, to, 0), false);
      });
      enqueue.assign({
        spot: to,
        into: 0,
        broken: [false, false],
        skipped: context.skipped + missing(context, event),
      });
    }),
    mark: assign({
      broken: ({ context, event }) =>
        context.broken.map((b, i) => b || ('i' in event && event.i === i)),
    }),
    count: assign({ skipped: ({ context }) => context.skipped + 1 }),
    loadedOne: assign({ skipped: 0 }),
    giveUp: ({ context: { players, spot, onUnavailable } }) => {
      console.warn('[reel] no file left to play');
      for (const player of players) player.pause();
      onUnavailable(spot);
    },
    seek: ({ context: { players, front }, event }) => {
      const shown = players[front];
      if (event.type === 'go' && shown.duration > 0)
        shown.seekBy(event.along * shown.duration - shown.currentTime);
    },
    seekInto: ({ context: { players, front, into }, event }) => {
      if (event.type === 'loaded' && into > 0)
        players[front].seekBy(into * event.duration - players[front].currentTime);
    },
    went: ({ context: { clips, onProgress }, event }) => {
      if (event.type === 'go') onProgress(share(clips, event.to, event.along), false);
    },
    played: ({ context: { clips, players, front, spot, onProgress }, event }) => {
      const { duration } = players[front];
      if (event.type === 'played' && duration > 0)
        onProgress(share(clips, spot, Math.min(1, event.currentTime / duration)), true);
    },
    // expo-video pauses players in the background and leaves resuming to us; playing also redraws the
    // picture, which Android drops with the hidden window's surface.
    resume: ({ context: { players, front } }) => players[front].play(),
  },
}).createMachine({
  context: ({ input: { start, ...input } }) => ({
    ...input,
    spot: start,
    front: 0,
    into: 0,
    broken: [false, false],
    skipped: 0,
  }),
  invoke: [{ src: 'listen', input: ({ context }) => context.players }, { src: 'away' }],
  initial: 'playing',
  on: {
    go: [
      { guard: 'onward', target: '.playing', actions: 'advance' },
      { target: '.loading', actions: ['jump', 'went'] },
    ],
    ended: [
      { guard: not('front') },
      { guard: 'spent', target: '.unavailable', actions: 'giveUp' },
      { guard: 'nextBroken', target: '.loading', actions: 'passOver' },
      { target: '.playing', actions: 'advance' },
    ],
    // shortcut: scrubbing onto a missing file retries it. Remember failed sources if retention during
    // long viewers makes repeated failed scrubs noticeable.
    failed: [
      { guard: not('front'), actions: 'mark' },
      { guard: 'spent', target: '.unavailable', actions: 'giveUp' },
      { guard: 'nextBroken', target: '.loading', actions: 'passOver' },
      {
        target: '.playing',
        actions: [() => console.warn('[reel] a file is missing'), 'advance', 'count'],
      },
    ],
    loaded: { actions: 'loadedOne' },
    played: { guard: 'front', actions: 'played' },
    back: { actions: 'resume' },
  },
  states: {
    unavailable: { type: 'final' },
    playing: {
      on: { go: { guard: 'here', actions: ['seek', 'went'] } },
    },
    loading: {
      on: {
        go: { guard: 'here', actions: [assign(({ event }) => ({ into: event.along })), 'went'] },
        loaded: { guard: 'front', target: 'playing', actions: ['seekInto', 'loadedOne'] },
      },
    },
  },
});
