import { files, modules } from '@/workout/__fixtures__/session';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import { createActor } from 'xstate';
import type { VideoPlayerEvents, VideoPlayerStatus, VideoSource, VideoTrack } from 'expo-video';

import { reps } from '@/workout/plan/plan';
import { deleteVideos, videoIndex } from '@/storage/set-files';
import { set as keptSet } from '@/challenges/__fixtures__/progress';
import { expand } from '@/workout/plan/plan';
import { dayReel, reelOf } from './reel';
import { openReel, reelPlayback } from './reel-playback';
import type { StepResult } from '@/workout/plan/results';
import type { Clock } from './video-clock';

vi.mock('@/account/cloud-video', () => ({
  playSource: (uri: string) => uri,
  isCloud: (uri: string) => uri.startsWith('https://'),
}));
vi.mock('expo-file-system', () => modules['expo-file-system']);
vi.mock('@/storage/account', () => ({ userId: () => 'local' }));
const app: { onChange: (state: string) => void } = vi.hoisted(() => ({ onChange: () => {} }));
vi.mock('react-native', () => ({
  AppState: {
    addEventListener: (_: string, listener: (state: string) => void) => {
      app.onChange = listener;
      return { remove: () => {} };
    },
  },
}));
afterEach(() => files.clear());

const set = (takes: string[]): StepResult => ({
  id: 'set',
  workoutId: 'workout',
  planStep: 0,
  counterVersion: '1.0.0',
  exercise: 'squat',
  round: 1,
  startedAt: 0,
  endedAt: 10_000,
  goal: reps(10),
  reps: 0,
  noReps: 0,
  heldMs: 0,
  attempts: [],
  takes,
  stats: null,
});

const clips = reelOf([set(['a']), set(['b', 'c'])]);

const portrait: VideoTrack = {
  id: '1',
  url: null,
  size: { width: 720, height: 1280 },
  mimeType: 'video/avc',
  isSupported: true,
  bitrate: null,
  averageBitrate: null,
  peakBitrate: null,
  frameRate: 30,
  videoRange: 'sdr',
};

function fake(file: string) {
  const status: { status: VideoPlayerStatus } = { status: 'loading' };
  const on: Partial<VideoPlayerEvents> = {};
  const tracks: VideoTrack[] = [];
  const player = {
    file,
    loads: 0,
    playing: false,
    duration: 0,
    currentTime: 0,
    availableVideoTracks: tracks,
    ...status,
    play: () => void (player.playing = true),
    pause: () => void (player.playing = false),
    seekBy: (seconds: number) => void (player.currentTime += seconds),
    replaceAsync: (source: VideoSource) => {
      Object.assign(player, {
        loads: player.loads + 1,
        file: typeof source === 'string' ? source : '',
        status: 'loading',
        duration: 0,
        currentTime: 0,
      });
      return Promise.resolve();
    },
    addListener: <E extends keyof VideoPlayerEvents>(event: E, listener: VideoPlayerEvents[E]) => {
      on[event] = listener;
      return { remove: () => void delete on[event] };
    },
    generateThumbnailsAsync: (): Promise<{ width: number; height: number }[]> =>
      Promise.resolve([{ width: 1280, height: 720 }]),
    listening: () => Object.keys(on),
    load: () => {
      player.status = 'readyToPlay';
      player.duration = 10;
      on.statusChange?.({ status: 'readyToPlay' });
      on.sourceLoad?.({
        duration: 10,
        videoSource: player.file,
        availableVideoTracks: player.availableVideoTracks,
        availableSubtitleTracks: [],
        availableAudioTracks: [],
      });
    },
    at: (currentTime: number) =>
      on.timeUpdate?.({
        currentTime,
        currentLiveTimestamp: null,
        currentOffsetFromLive: null,
        bufferedPosition: 10,
      }),
    end: () => on.playToEnd?.(),
    stall: () => {
      player.status = 'loading';
      on.statusChange?.({ status: 'loading' });
    },
    fail: () => {
      player.status = 'error';
      on.statusChange?.({ status: 'error' });
    },
  };
  return player;
}

function reel(missing: readonly string[] = [], loaded = false) {
  const source = openReel(clips, { clip: 0, part: 0 });
  const players = [fake(source.first), fake(source.next)] as const;
  players[0].play();
  for (const player of players) if (missing.includes(player.file)) player.status = 'error';
  if (loaded) Object.assign(players[0], { status: 'readyToPlay', duration: 10 });
  const onProgress = vi.fn<(along: number, glide: boolean) => void>();
  const onClock = vi.fn<(clock: Clock | null) => void>();
  const actor = createActor(reelPlayback, {
    input: { clips, players, start: source.start, onProgress, onClock },
  }).start();
  const on = () => players.map(({ file, playing }) => (playing ? file : `(${file})`)).join(' ');
  return {
    players,
    actor,
    onProgress,
    onClock,
    on,
    spot: () => actor.getSnapshot().context.spot,
  };
}

describe('the reel playback', () => {
  it("learns each take's upright shape once it loads, so a landscape take can sit between the controls", async () => {
    const { players, actor } = reel();
    expect(actor.getSnapshot().context.shapes).toEqual([null, null]);
    players[0].load();
    await vi.waitFor(() => expect(actor.getSnapshot().context.shapes).toEqual([1280 / 720, null]));
  });

  it('keeps the last shape while a jump loads another take, so the frame never loses its size', async () => {
    const { players, actor } = reel();
    players[0].load();
    await vi.waitFor(() => expect(actor.getSnapshot().context.shapes[0]).toBe(1280 / 720));
    actor.send({ type: 'go', to: { clip: 1, part: 1 }, along: 0 });
    const { front, shapes } = actor.getSnapshot().context;
    expect(shapes[front]).toBe(1280 / 720);
  });

  it("knows the shown take's length for the share menu, and forgets it while a jump loads another", () => {
    const { players, actor } = reel();
    const length = () => {
      const { front, lengths } = actor.getSnapshot().context;
      return lengths[front];
    };
    players[0].load();
    expect(length()).toBe(10);
    actor.send({ type: 'go', to: { clip: 1, part: 1 }, along: 0 });
    expect(length()).toBeNull();
    players[0].load();
    expect(length()).toBe(10);
  });

  it('shows the take on screen loading until it is ready, one ready before the reel listened included', () => {
    const loading = ({ context }: ReturnType<typeof fresh.actor.getSnapshot>) =>
      context.waiting[context.front];
    const fresh = reel();
    expect(loading(fresh.actor.getSnapshot())).toBe(true);
    fresh.players[0].load();
    expect(loading(fresh.actor.getSnapshot())).toBe(false);
    const ready = reel([], true);
    expect(loading(ready.actor.getSnapshot())).toBe(false);
  });

  it('learns the shape and length of a take that loaded before the reel started listening', async () => {
    const { actor } = reel([], true);
    await vi.waitFor(() => expect(actor.getSnapshot().context.shapes).toEqual([1280 / 720, null]));
    expect(actor.getSnapshot().context.lengths[0]).toBe(10);
  });

  it('keeps the last shape when the next take is not shaped yet, so the frame never loses its size', async () => {
    const { players, actor } = reel();
    players[0].load();
    await vi.waitFor(() => expect(actor.getSnapshot().context.shapes[0]).toBe(1280 / 720));
    actor.send({ type: 'go', to: { clip: 1, part: 0 }, along: 0 });
    const { front, shapes } = actor.getSnapshot().context;
    expect(front).toBe(1);
    expect(shapes[front]).toBe(1280 / 720);
  });

  it('shows a take whose first frame cannot be read across the whole area, not hidden', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { players, actor } = reel();
    players[0].generateThumbnailsAsync = () => Promise.reject(new Error('no frame'));
    players[0].load();
    await vi.waitFor(() => expect(actor.getSnapshot().context.shapes[0]).toBe('unread'));
  });

  it("shows a take in its video track's shape as it loads, before its first frame is read over the network", async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { players, actor } = reel();
    let readFrame: (frames: { width: number; height: number }[]) => void = () => {};
    players[0].generateThumbnailsAsync = () => new Promise((resolve) => (readFrame = resolve));
    players[0].availableVideoTracks = [portrait];
    players[0].load();
    expect(actor.getSnapshot().context.shapes[0]).toBe(720 / 1280);
    readFrame([{ width: 1280, height: 720 }]);
    await vi.waitFor(() => expect(actor.getSnapshot().context.shapes[0]).toBe(1280 / 720));
  });

  it("keeps the video track's shape when the first frame cannot be read offline", async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { players, actor } = reel();
    let fail: (error: Error) => void = () => {};
    players[0].generateThumbnailsAsync = () => new Promise((_, reject) => (fail = reject));
    players[0].availableVideoTracks = [portrait];
    players[0].load();
    fail(new Error('Unable to resolve host'));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(actor.getSnapshot().context.shapes[0]).toBe(720 / 1280);
  });

  it('ends each file straight into the next, the other player loading the one after', () => {
    const { players, on, spot } = reel();
    players[0].end();
    expect(on()).toBe('(c) b');
    expect(spot()).toEqual({ clip: 1, part: 0 });
    players[1].end();
    expect(on()).toBe('c (a)');
    players[0].end();
    expect(on()).toBe('(b) a');
    expect(spot()).toEqual({ clip: 0, part: 0 });
  });

  it('moves only with the player on screen', () => {
    const { players, on, onProgress } = reel();
    players[0].load();
    players[1].load();
    players[1].end();
    players[1].at(5);
    expect(on()).toBe('a (b)');
    expect(onProgress).not.toHaveBeenCalled();
    players[0].at(5);
    expect(onProgress).toHaveBeenLastCalledWith(0.5, true);
  });

  it('measures progress through the whole clip, not the file', () => {
    const { players, actor, onProgress } = reel();
    actor.send({ type: 'go', to: { clip: 1, part: 1 }, along: 0 });
    expect(onProgress).toHaveBeenLastCalledWith(0.5, false);
    players[0].load();
    players[0].at(5);
    expect(onProgress).toHaveBeenLastCalledWith(0.75, true);
  });

  it('seeks within the file on screen', () => {
    const { players, actor } = reel();
    players[0].load();
    actor.send({ type: 'go', to: { clip: 0, part: 0 }, along: 0.5 });
    expect(players[0].currentTime).toBe(5);
  });

  it('resumes a scrub across files where the finger stopped once the file loads', () => {
    const { players, actor, on, onProgress } = reel();
    players[0].load();
    actor.send({ type: 'go', to: { clip: 1, part: 1 }, along: 0.3 });
    expect(on()).toBe('c (a)');
    actor.send({ type: 'go', to: { clip: 1, part: 1 }, along: 0.6 });
    expect(onProgress).toHaveBeenLastCalledWith(0.8, false);
    expect(players[0]).toMatchObject({ currentTime: 0, loads: 1 });
    players[1].load();
    expect(players[0].currentTime).toBe(0);
    players[0].load();
    expect(players[0].currentTime).toBe(6);
  });

  it('drops a pending seek when the reel moves on', () => {
    const { players, actor, on } = reel();
    actor.send({ type: 'go', to: { clip: 1, part: 1 }, along: 0.5 });
    actor.send({ type: 'go', to: { clip: 0, part: 0 }, along: 0 });
    expect(on()).toBe('(b) a');
    players[1].load();
    expect(players[1].currentTime).toBe(0);
  });

  it('passes over a missing file, the one it opens on included', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { on, spot } = reel(['a']);
    expect(on()).toBe('(c) b');
    expect(spot()).toEqual({ clip: 1, part: 0 });
  });

  it('passes over a missing waiting file when the one on screen ends', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { players, actor, on, spot } = reel();
    actor.send({ type: 'go', to: { clip: 1, part: 0 }, along: 0.5 });
    players[1].fail();
    expect(on()).toBe('b (c)');
    players[0].load();
    players[0].end();
    expect(on()).toBe('a (b)');
    expect(spot()).toEqual({ clip: 0, part: 0 });
    players[0].load();
    actor.send({ type: 'go', to: { clip: 0, part: 0 }, along: 0.5 });
    expect(players[0].currentTime).toBe(5);
  });

  it('stops once it has passed over every file, rather than round and round', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { players, actor } = reel(['a', 'b']);
    for (let i = 0; i < 10; i++) players[actor.getSnapshot().context.front].fail();
    expect(players.some(({ playing }) => playing)).toBe(false);
    expect(players[0].loads + players[1].loads).toBeLessThanOrEqual(4);
  });

  it('plays the file on screen again when the app comes back from the background', () => {
    const { players, on } = reel();
    players[0].end();
    app.onChange('background');
    for (const player of players) player.pause();
    app.onChange('active');
    expect(on()).toBe('(c) b');
  });

  it('stays paused while held, even when the app comes back, and plays on release', () => {
    const { players, actor, on } = reel();
    actor.send({ type: 'hold' });
    app.onChange('background');
    app.onChange('active');
    expect(on()).toBe('(a) (b)');
    actor.send({ type: 'release' });
    expect(on()).toBe('a (b)');
    expect(players[1].playing).toBe(false);
  });

  it('starts nothing while held, whether a take ends or the reel jumps', () => {
    const { players, actor, on } = reel();
    actor.send({ type: 'hold' });
    players[0].end();
    expect(on()).toBe('(c) (b)');
    actor.send({ type: 'go', to: { clip: 0, part: 0 }, along: 0 });
    expect(on()).toBe('(b) (a)');
    actor.send({ type: 'release' });
    expect(on()).toBe('(b) a');
  });

  it("tells the skeleton the shown take's time as it plays, and only the player on screen's", () => {
    const { players, onClock } = reel();
    players[0].load();
    players[1].load();
    players[1].at(3);
    expect(onClock).not.toHaveBeenCalled();
    players[0].at(5);
    expect(onClock).toHaveBeenLastCalledWith({ take: 'a', time: 5, playing: true, glide: true });
  });

  it('pins the time where a hold stops the take, and gives none after a scrub within it until the player reports', () => {
    const { players, actor, onClock } = reel();
    players[0].load();
    players[0].currentTime = 5.2;
    actor.send({ type: 'hold' });
    expect(onClock).toHaveBeenLastCalledWith({
      take: 'a',
      time: 5.2,
      playing: false,
      glide: false,
    });
    actor.send({ type: 'release' });
    expect(onClock).toHaveBeenLastCalledWith({ take: 'a', time: 5.2, playing: true, glide: false });
    players[0].seekBy = () => {};
    actor.send({ type: 'go', to: { clip: 0, part: 0 }, along: 0.3 });
    expect(onClock).toHaveBeenLastCalledWith(null);
    players[0].at(3);
    expect(onClock).toHaveBeenLastCalledWith({ take: 'a', time: 3, playing: true, glide: true });
  });

  it('stands the time still while the take on screen stalls to load more', () => {
    const { players, onClock } = reel();
    players[0].load();
    players[0].currentTime = 5;
    players[0].at(5);
    players[0].stall();
    expect(onClock).toHaveBeenLastCalledWith({ take: 'a', time: 5, playing: false, glide: false });
  });

  it('drops the time while the app is away, so a paused take is not drawn ahead of itself on return', () => {
    const { players, actor, onClock } = reel();
    players[0].load();
    players[0].at(5);
    actor.send({ type: 'away' });
    players[0].at(5.1);
    expect(onClock).toHaveBeenLastCalledWith(null);
    actor.send({ type: 'back' });
    players[0].at(5.1);
    expect(onClock).toHaveBeenLastCalledWith({ take: 'a', time: 5.1, playing: true, glide: true });
  });

  it("never labels a player's old take with the new one when the reel moves on twice before it loads", () => {
    const { players, onClock } = reel();
    players[0].load();
    players[1].load();
    players[0].end();
    players[1].end();
    players[0].at(7);
    expect(onClock).toHaveBeenLastCalledWith(null);
    players[0].load();
    players[0].at(0.2);
    expect(onClock).toHaveBeenLastCalledWith({ take: 'c', time: 0.2, playing: true, glide: true });
  });

  it('gives no time once the take changes, until the new take reports its own', () => {
    const { players, actor, onClock } = reel();
    players[0].load();
    players[0].at(5);
    players[1].load();
    players[0].end();
    expect(onClock).toHaveBeenLastCalledWith(null);
    players[1].at(0.1);
    expect(onClock).toHaveBeenLastCalledWith({ take: 'b', time: 0.1, playing: true, glide: true });
    actor.send({ type: 'go', to: { clip: 0, part: 0 }, along: 0 });
    expect(onClock).toHaveBeenLastCalledWith(null);
    players[1].at(4);
    actor.send({ type: 'hold' });
    actor.send({ type: 'release' });
    expect(onClock).toHaveBeenLastCalledWith(null);
    players[1].load();
    players[1].at(0.2);
    expect(onClock).toHaveBeenLastCalledWith({ take: 'a', time: 0.2, playing: true, glide: true });
  });

  it('gives no time while it passes over a missing file', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { players, onClock } = reel();
    players[0].load();
    players[0].at(5);
    players[1].fail();
    players[0].end();
    expect(onClock).toHaveBeenLastCalledWith(null);
  });

  it('gives no time once it gives up on the reel', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const only = reelOf([set(['a'])]);
    const players = [fake('a'), fake('a')] as const;
    const onClock = vi.fn<(clock: Clock | null) => void>();
    createActor(reelPlayback, {
      input: { clips: only, players, start: { clip: 0, part: 0 }, onProgress: () => {}, onClock },
    }).start();
    players[0].load();
    players[0].at(5);
    players[1].fail();
    players[0].fail();
    expect(onClock).toHaveBeenLastCalledWith(null);
  });

  it('stops listening to the players when it stops', () => {
    const { players, actor } = reel();
    actor.stop();
    expect(players.map((player) => player.listening())).toEqual([[], []]);
  });
});

it('closes safely when retention deletes the last clip during viewing', () => {
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  const path = 'document/local/videos/saved-0.mp4';
  files.add(path);
  const steps = expand([{ rounds: 1, steps: [{ exercise: 'pushup', goal: reps(10) }] }]);
  const kept = [keptSet('workout', 10, { id: 'saved' })];
  const source = openReel(dayReel(steps, kept, videoIndex()), { clip: 0, part: 0 });
  const players = [fake(source.first), fake(source.next)] as const;
  const actor = createActor(reelPlayback, {
    input: {
      clips: source.clips,
      start: source.start,
      players,
      onProgress: () => {},
      onClock: () => {},
    },
  }).start();
  try {
    players[0].play();
    players[0].load();
    deleteVideos(['saved']);
    players[0].fail();
    players[1].fail();
    expect(actor.getSnapshot().status).toBe('done');
    expect(actor.getSnapshot().context.lostCloud).toBe(false);
    expect(players.some(({ playing }) => playing)).toBe(false);
  } finally {
    actor.stop();
  }
});

describe('a reel with a take in the cloud', () => {
  function cloudReel(clips = reelOf([set(['https://cloud/a']), set(['b'])])) {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const source = openReel(clips, { clip: 0, part: 0 });
    const players = [fake(source.first), fake(source.next)] as const;
    const actor = createActor(reelPlayback, {
      input: { clips, players, start: source.start, onProgress: () => {}, onClock: () => {} },
    }).start();
    return { players, actor, lostCloud: () => actor.getSnapshot().context.lostCloud };
  }

  it('says it skipped the cloud take that would not load, until the viewer moves', () => {
    const { players, actor, lostCloud } = cloudReel();
    players[0].fail();
    expect(actor.getSnapshot().context.spot).toEqual({ clip: 1, part: 0 });
    expect(lostCloud()).toBe(true);
    actor.send({ type: 'go', to: { clip: 1, part: 0 }, along: 0.5 });
    expect(lostCloud()).toBe(false);
  });

  it('says it skipped a cloud take that failed while it waited its turn', () => {
    const { players, actor, lostCloud } = cloudReel(
      reelOf([set(['a']), set(['https://cloud/b']), set(['c'])]),
    );
    players[1].fail();
    expect(lostCloud()).toBe(false);
    players[0].load();
    players[0].end();
    expect(actor.getSnapshot().context.spot).toEqual({ clip: 2, part: 0 });
    expect(lostCloud()).toBe(true);
  });

  it('keeps waiting on a cloud take still loading, however often the viewer taps a missing set', () => {
    const { players, actor } = cloudReel();
    const missingFails = () =>
      players.filter((p) => p.file === 'b' && p.status === 'loading').forEach((p) => p.fail());
    missingFails();
    for (let tap = 0; tap < 4; tap++) {
      actor.send({ type: 'go', to: { clip: 1, part: 0 }, along: 0 });
      missingFails();
      missingFails();
    }
    const { front } = actor.getSnapshot().context;
    expect(actor.getSnapshot().status).toBe('active');
    expect(players[front].file).toBe('https://cloud/a');
  });

  it('stops, still knowing why, when the only take is in the cloud and will not load', () => {
    const { players, actor, lostCloud } = cloudReel(reelOf([set(['https://cloud/a'])]));
    for (let i = 0; i < 10; i++) players[actor.getSnapshot().context.front].fail();
    expect(actor.getSnapshot().status).toBe('done');
    expect(lostCloud()).toBe(true);
  });

  it('stops knowing why when the waiting player fails first, both loading the only cloud take', () => {
    const { players, actor, lostCloud } = cloudReel(reelOf([set(['https://cloud/a'])]));
    players[1].fail();
    players[0].fail();
    expect(actor.getSnapshot().status).toBe('done');
    expect(lostCloud()).toBe(true);
  });

  it('stops knowing why when the viewer scrubbed back to the cloud takes between failures', () => {
    const { players, actor, lostCloud } = cloudReel(
      reelOf([set(['https://cloud/a']), set(['https://cloud/b'])]),
    );
    players[0].fail();
    actor.send({ type: 'go', to: { clip: 0, part: 0 }, along: 0.5 });
    for (let i = 0; i < 10 && actor.getSnapshot().status === 'active'; i++) {
      const front = actor.getSnapshot().context.front;
      players[1 - front].fail();
      players[front].fail();
    }
    expect(actor.getSnapshot().status).toBe('done');
    expect(lostCloud()).toBe(true);
  });
});
