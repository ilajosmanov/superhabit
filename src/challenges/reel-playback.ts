import type { VideoPlayer, VideoTrack } from 'expo-video';
import { assign, enqueueActions, fromCallback, not, setup } from 'xstate';

import { after, type Clip, type Spot } from './reel';
import type { Clock } from './video-clock';
import { appAway, type AwayEvent } from '@/workout/session/app-away';
import { isCloud, playSource } from '@/account/cloud-video';
import { warn } from '@/lib/log';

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
  | 'availableVideoTracks'
> & {
  generateThumbnailsAsync: (at: number) => Promise<readonly { width: number; height: number }[]>;
};

type Events =
  | { type: 'go'; to: Spot; along: number }
  | { type: 'ended'; i: number }
  | { type: 'loaded'; i: number; duration: number }
  | { type: 'shaped'; i: number; shape: Shape }
  | { type: 'hold' }
  | { type: 'release' }
  | { type: 'played'; i: number; currentTime: number }
  | { type: 'failed'; i: number }
  | { type: 'waiting'; i: number; waiting: boolean }
  | AwayEvent;

export type Shape = number | 'unread';

type Input = {
  clips: readonly Clip[];
  players: readonly [Player, Player];
  start: Spot;
  onProgress: (along: number, glide: boolean) => void;
  onClock: (clock: Clock | null) => void;
};

type Context = Omit<Input, 'start'> & {
  spot: Spot;
  front: number;
  into: number;
  broken: readonly boolean[];
  skipped: number;
  shapes: readonly (Shape | null)[];
  lengths: readonly (number | null)[];
  held: boolean;
  away: boolean;
  lostCloud: boolean;
  waiting: readonly boolean[];
};

const same = (a: Spot, b: Spot) => a.clip === b.clip && a.part === b.part;
const uri = (clips: readonly Clip[], { clip, part }: Spot) => clips[clip].takes[part];
export function openReel(clips: readonly Clip[], start: Spot) {
  return { clips, start, first: uri(clips, start), next: uri(clips, after(clips, start)) };
}

const share = (clips: readonly Clip[], at: Spot, along: number) =>
  (at.part + along) / clips[at.clip].takes.length;
const missed = ({ clips, spot, broken, front }: Context, event: Events) => [
  ...(event.type === 'failed' ? [spot] : []),
  ...(broken[1 - front] ? [after(clips, spot)] : []),
];
const missing = (context: Context, event: Events) => missed(context, event).length;
const only = <T>(values: readonly (T | null)[], i: number, value = values[i]) =>
  values.map((_, j) => (j === i ? value : null));
const start = (player: Player, held: boolean) => {
  if (!held) player.play();
};

function load({ clips, players, front, held }: Context, to: Spot) {
  void players[front].replaceAsync(playSource(uri(clips, to)));
  start(players[front], held);
  void players[1 - front].replaceAsync(playSource(uri(clips, after(clips, to))));
}

const listen = fromCallback<Events, readonly Player[], Events>(({ input: players, sendBack }) => {
  const loads = players.map(() => 0);
  let stopped = false;
  const shapeOf = (player: Player, i: number, tracks: readonly VideoTrack[]) => {
    const load = ++loads[i];
    const shaped = (shape: Shape) => {
      if (!stopped && load === loads[i]) sendBack({ type: 'shaped', i, shape });
    };
    const size = tracks[0]?.size;
    const stored = size && size.width > 0 && size.height > 0 ? size.width / size.height : null;
    if (stored !== null) shaped(stored);
    player.generateThumbnailsAsync(0).then(
      ([still]) => shaped(still ? still.width / still.height : (stored ?? 'unread')),
      (error) => {
        warn('reel', "could not read a take's shape", error);
        shaped(stored ?? 'unread');
      },
    );
  };
  const loaded = (player: Player, i: number, duration: number, tracks: readonly VideoTrack[]) => {
    sendBack({ type: 'loaded', i, duration });
    shapeOf(player, i, tracks);
  };
  const subscriptions = players.flatMap((player, i) => [
    player.addListener('playToEnd', () => sendBack({ type: 'ended', i })),
    player.addListener('sourceLoad', ({ duration, availableVideoTracks }) =>
      loaded(player, i, duration, availableVideoTracks),
    ),
    player.addListener('timeUpdate', ({ currentTime }) =>
      sendBack({ type: 'played', i, currentTime }),
    ),
    player.addListener('statusChange', ({ status }) => {
      sendBack({ type: 'waiting', i, waiting: status === 'loading' });
      if (status === 'error') sendBack({ type: 'failed', i });
    }),
  ]);
  players.forEach((player, i) => {
    sendBack({ type: 'waiting', i, waiting: player.status === 'loading' });
    if (player.status === 'error') sendBack({ type: 'failed', i });
    if (player.status === 'readyToPlay')
      loaded(player, i, player.duration, player.availableVideoTracks);
  });
  return () => {
    stopped = true;
    subscriptions.forEach((subscription) => subscription.remove());
  };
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
    noteLost: undefined;
    forgetLost: undefined;
    loadedOne: undefined;
    giveUp: undefined;
    wait: undefined;
    unclock: undefined;
    seek: undefined;
    seekInto: undefined;
    went: undefined;
    played: undefined;
    resume: undefined;
    hold: undefined;
    release: undefined;
    clock: undefined;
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
      ({
        context: {
          clips,
          players,
          spot,
          front,
          broken,
          shapes,
          lengths,
          held,
          onProgress,
          onClock,
        },
        enqueue,
      }) => {
        const next = after(clips, spot);
        enqueue(() => {
          start(players[1 - front], held);
          players[front].pause();
          onProgress(share(clips, next, 0), false);
          onClock(null);
          void players[front].replaceAsync(playSource(uri(clips, after(clips, next))));
        });
        enqueue.assign({
          spot: next,
          front: 1 - front,
          broken: [0, 1].map((i) => i !== front && broken[i]),
          shapes: only(shapes, 1 - front, shapes[1 - front] ?? shapes[front]),
          lengths: only(lengths, 1 - front),
        });
      },
    ),
    jump: enqueueActions(({ context, event, enqueue }) => {
      if (event.type !== 'go') return;
      enqueue(() => {
        load(context, event.to);
        context.onClock(null);
      });
      enqueue.assign({
        spot: event.to,
        into: event.along,
        broken: [false, false],
        skipped: 0,
        shapes: only(context.shapes, context.front),
        lengths: [null, null],
      });
    }),
    passOver: enqueueActions(({ context, event, enqueue }) => {
      const to = after(context.clips, after(context.clips, context.spot));
      enqueue(() => {
        warn('reel', 'a file is missing');
        load(context, to);
        context.onProgress(share(context.clips, to, 0), false);
        context.onClock(null);
      });
      enqueue.assign({
        spot: to,
        into: 0,
        broken: [false, false],
        shapes: only(context.shapes, context.front),
        lengths: [null, null],
        skipped: context.skipped + missing(context, event),
      });
    }),
    mark: assign({
      broken: ({ context, event }) =>
        context.broken.map((b, i) => b || ('i' in event && event.i === i)),
    }),
    count: assign({ skipped: ({ context }) => context.skipped + 1 }),
    noteLost: assign({
      lostCloud: ({ context, event }) =>
        context.lostCloud || missed(context, event).some((at) => isCloud(uri(context.clips, at))),
    }),
    forgetLost: assign({ lostCloud: false }),
    loadedOne: assign({
      skipped: 0,
      lengths: ({ context, event }) =>
        context.lengths.map((length, i) =>
          event.type === 'loaded' && event.i === i ? event.duration : length,
        ),
    }),
    giveUp: ({ context: { players, onClock } }) => {
      warn('reel', 'no file left to play');
      for (const player of players) player.pause();
      onClock(null);
    },
    wait: assign({
      waiting: ({ context, event }) =>
        context.waiting.map((was, i) =>
          event.type === 'waiting' && event.i === i ? event.waiting : was,
        ),
    }),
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
    resume: ({ context: { players, front, held } }) => start(players[front], held),
    hold: enqueueActions(({ context: { players, front }, enqueue }) => {
      enqueue.assign({ held: true });
      enqueue(() => players[front].pause());
    }),
    release: enqueueActions(({ enqueue }) => {
      enqueue.assign({ held: false });
      enqueue('resume');
    }),
    clock: ({
      context: { clips, spot, players, front, held, away, waiting, lengths, onClock },
      event,
    }) => {
      if (away || lengths[front] === null) return;
      onClock({
        take: uri(clips, spot),
        time: event.type === 'played' ? event.currentTime : players[front].currentTime,
        playing: !held && !waiting[front],
        glide: event.type === 'played',
      });
    },
    unclock: ({ context: { onClock } }) => onClock(null),
  },
}).createMachine({
  context: ({ input: { start, ...input } }) => ({
    ...input,
    spot: start,
    front: 0,
    into: 0,
    broken: [false, false],
    skipped: 0,
    shapes: [null, null],
    lengths: [null, null],
    held: false,
    away: false,
    lostCloud: false,
    waiting: [false, false],
  }),
  invoke: [{ src: 'listen', input: ({ context }) => context.players }, { src: 'away' }],
  initial: 'playing',
  on: {
    go: [
      { guard: 'onward', target: '.playing', actions: ['forgetLost', 'advance'] },
      { target: '.loading', actions: ['forgetLost', 'jump', 'went'] },
    ],
    ended: [
      { guard: not('front') },
      { guard: 'spent', target: '.unavailable', actions: ['noteLost', 'giveUp'] },
      { guard: 'nextBroken', target: '.loading', actions: ['noteLost', 'passOver'] },
      { target: '.playing', actions: 'advance' },
    ],
    // shortcut: scrubbing onto a missing file retries it. Remember failed sources if retention during
    // long viewers makes repeated failed scrubs noticeable.
    failed: [
      { guard: not('front'), actions: 'mark' },
      { guard: 'spent', target: '.unavailable', actions: ['noteLost', 'giveUp'] },
      { guard: 'nextBroken', target: '.loading', actions: ['noteLost', 'passOver'] },
      {
        target: '.playing',
        actions: [() => warn('reel', 'a file is missing'), 'noteLost', 'advance', 'count'],
      },
    ],
    loaded: { actions: 'loadedOne' },
    waiting: [{ guard: 'front', actions: ['wait', 'clock'] }, { actions: 'wait' }],
    shaped: {
      actions: assign({
        shapes: ({ context, event }) =>
          context.shapes.map((shape, i) =>
            event.type === 'shaped' && event.i === i ? event.shape : shape,
          ),
      }),
    },
    played: { guard: 'front', actions: ['played', 'clock'] },
    away: { actions: [assign({ away: true }), 'unclock'] },
    back: { actions: [assign({ away: false }), 'resume'] },
    hold: { actions: ['hold', 'clock'] },
    release: { actions: ['release', 'clock'] },
  },
  states: {
    unavailable: { type: 'final' },
    playing: {
      on: { go: { guard: 'here', actions: ['forgetLost', 'seek', 'went', 'unclock'] } },
    },
    loading: {
      on: {
        go: {
          guard: 'here',
          actions: ['forgetLost', assign(({ event }) => ({ into: event.along })), 'went'],
        },
        loaded: { guard: 'front', target: 'playing', actions: ['seekInto', 'loadedOne'] },
      },
    },
  },
});
