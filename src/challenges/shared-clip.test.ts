import { describe, expect, it, vi } from 'vite-plus/test';
import { createActor } from 'xstate';

import { loadLiveCount, type LiveCount } from './live-count';
import { makeSticker } from './share-card';
import { makeShareCopy, measure } from './share-copy';
import { shareClip } from './shared-clip';

vi.mock('./share-copy', () => ({
  makeShareCopy: vi.fn(),
  measure: vi.fn(async () => ({ duration: filmed.seconds, width: 720, height: 960 })),
}));
vi.mock('./share-card', () => ({
  makeSticker: vi.fn(async () => STICKER),
  makeLivePreview: vi.fn(async () => ({ uri: PREVIEW, aspect: 0.6, natural: 0.8 })),
}));
vi.mock('./live-count', () => ({
  loadLiveCount: vi.fn(async () => null),
  countText: (_hold: boolean, value: number) => String(value),
}));
vi.mock('expo-sharing', () => ({ isAvailableAsync: async () => true, shareAsync: vi.fn() }));
vi.mock('expo-constants', () => ({ default: { expoConfig: { extra: { metaAppId: '1234' } } } }));
vi.mock('expo-file-system', () => ({
  File: class {
    readonly exists: boolean;
    constructor(uri: string) {
      this.exists = !uri.includes('swept');
    }
  },
}));
vi.mock('reprepgo-instagram-share', () => ({
  isInstalled: vi.fn(async () => true),
  shareToStory: vi.fn(async () => 'opened'),
  shareToReel: vi.fn(async () => 'opened'),
}));
vi.mock('react-native', () => ({
  AccessibilityInfo: { announceForAccessibilityWithOptions: vi.fn() },
  AppState: {
    addEventListener: (_: string, listener: (state: string) => void) => {
      phone.listeners.add(listener);
      return { remove: () => phone.listeners.delete(listener) };
    },
  },
}));
const { shareAsync } = await import('expo-sharing');
const { isInstalled, shareToReel, shareToStory } = await import('reprepgo-instagram-share');

const TAKE = 'file:///documents/local/videos/set-1-0.mov';
const { STICKER, PREVIEW, filmed, phone } = vi.hoisted(() => ({
  STICKER: 'file:///cache/shared/reprepgo-1.png',
  PREVIEW: 'file:///cache/shared/reprepgo-2.png',
  filmed: { seconds: 0 },
  phone: { listeners: new Set<(state: string) => void>() },
}));
const STATS = {
  set: 'SET 2 OF 4',
  exercise: 'push-ups',
  count: 18,
  goal: 20,
  hold: false,
  met: false,
  streak: 6,
};
const GOT = { exercise: 'pushup', amount: 18, goal: 20, met: false } as const;
const LIVE: LiveCount = { hold: false, at: [1.2, 2.4], value: [1, 2], litFrom: Infinity };
const settle = () => new Promise((resolve) => setTimeout(resolve));
function share(target: 'story' | 'reel' | 'more', seconds: number, marked: boolean) {
  filmed.seconds = seconds;
  return { type: 'share', path: TAKE, marked, target, stats: STATS, got: GOT } as const;
}

function pendingMake() {
  const make: {
    signal?: AbortSignal;
    progress?: (done: number) => void;
    finish?: (uri: string) => void;
    fail?: (error: Error) => void;
  } = {};
  vi.mocked(makeShareCopy).mockImplementation(
    (_path, _take, _options, signal, onDone) =>
      new Promise((resolve, reject) => {
        Object.assign(make, { signal, progress: onDone, finish: resolve, fail: reject });
      }),
  );
  return make;
}

describe('sharing a take', () => {
  it('sends a paid take through the share sheet as filmed, with no card', async () => {
    const actor = createActor(shareClip).start();
    actor.send(share('more', 10, false));
    await settle();
    expect(makeShareCopy).not.toHaveBeenCalled();
    expect(makeSticker).not.toHaveBeenCalled();
    expect(shareAsync).toHaveBeenCalledWith(
      TAKE,
      expect.objectContaining({ mimeType: 'video/quicktime' }),
    );
    expect(actor.getSnapshot().value).toBe('idle');
  });

  it('sends a free take only once its copy is made, with the mark and our name on the card, progress meanwhile', async () => {
    const make = pendingMake();
    const actor = createActor(shareClip).start();
    actor.send(share('more', 10, true));
    await settle();
    expect(makeShareCopy).toHaveBeenCalledWith(
      TAKE,
      expect.anything(),
      { mark: true, card: { stats: STATS, named: true } },
      expect.anything(),
      expect.anything(),
    );
    make.progress?.(0.4);
    expect(actor.getSnapshot().context.done).toBe(0.4);
    actor.send(share('more', 10, true));
    expect(makeShareCopy).toHaveBeenCalledTimes(1);
    expect(shareAsync).not.toHaveBeenCalled();

    make.finish?.('file:///cache/shared/1.mp4');
    await settle();
    expect(shareAsync).toHaveBeenCalledWith(
      'file:///cache/shared/1.mp4',
      expect.objectContaining({ mimeType: 'video/mp4' }),
    );
    expect(actor.getSnapshot().value).toBe('idle');
  });

  it('holds a video made while the app is hidden, and sends it when the app is back', async () => {
    const make = pendingMake();
    const actor = createActor(shareClip).start();
    actor.send(share('story', 10, true));
    await settle();
    for (const listener of phone.listeners) listener('background');
    make.finish?.('file:///cache/shared/1.mp4');
    await settle();
    expect(shareToStory).not.toHaveBeenCalled();
    expect(actor.getSnapshot().value).toBe('held');

    for (const listener of phone.listeners) listener('active');
    await settle();
    expect(shareToStory).toHaveBeenCalledWith('file:///cache/shared/1.mp4', {
      appId: '1234',
      stickerUri: STICKER,
    });
    expect(actor.getSnapshot().value).toBe('idle');
  });

  it('cancels the make when the viewer closes, and shares nothing', async () => {
    const make = pendingMake();
    const actor = createActor(shareClip).start();
    actor.send(share('more', 10, true));
    await settle();
    actor.stop();
    expect(make.signal?.aborted).toBe(true);
    make.fail?.(new Error('aborted'));
    await settle();
    expect(shareAsync).not.toHaveBeenCalled();
  });

  it('says a failed make failed, shares nothing, and lets you try again', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const make = pendingMake();
    const actor = createActor(shareClip).start();
    actor.send(share('more', 10, true));
    await settle();
    make.fail?.(new Error('no encoder'));
    await settle();
    expect(actor.getSnapshot().context.problem).toEqual({ kind: 'make', path: TAKE });
    expect(shareAsync).not.toHaveBeenCalled();

    actor.send(share('more', 10, true));
    expect(actor.getSnapshot().context.problem).toBeNull();
    await settle();
    expect(makeShareCopy).toHaveBeenCalledTimes(2);
  });

  it('says a take swept from the phone is gone, and makes nothing', async () => {
    const actor = createActor(shareClip).start();
    const swept = 'file:///documents/local/videos/swept-0.mp4';
    actor.send({ ...share('story', 10, true), path: swept });
    await settle();
    expect(actor.getSnapshot().context.problem).toEqual({ kind: 'gone', path: swept });
    expect(makeShareCopy).not.toHaveBeenCalled();
    expect(shareToStory).not.toHaveBeenCalled();
  });
});

describe('sharing a take to Instagram', () => {
  it('offers Instagram only when it is on the phone', async () => {
    const actor = createActor(shareClip).start();
    expect(actor.getSnapshot().context.instagram).toBe(false);
    await settle();
    expect(actor.getSnapshot().context.instagram).toBe(true);

    vi.mocked(isInstalled).mockResolvedValueOnce(false);
    const without = createActor(shareClip).start();
    await settle();
    expect(without.getSnapshot().context.instagram).toBe(false);
  });

  it("opens a Story with the free take's marked copy, the stats sticker and our App ID", async () => {
    const make = pendingMake();
    const actor = createActor(shareClip).start();
    actor.send(share('story', 10, true));
    await settle();
    expect(makeSticker).toHaveBeenCalledWith(STATS);
    expect(makeShareCopy).toHaveBeenCalledWith(
      TAKE,
      expect.anything(),
      expect.objectContaining({ mark: true, keep: undefined }),
      expect.anything(),
      expect.anything(),
    );
    make.finish?.('file:///cache/shared/1.mp4');
    await settle();
    expect(shareToStory).toHaveBeenCalledWith('file:///cache/shared/1.mp4', {
      appId: '1234',
      stickerUri: STICKER,
    });
    expect(shareAsync).not.toHaveBeenCalled();
  });

  it('sends a paid Reel that fits as filmed, with its sticker and no copy made', async () => {
    const actor = createActor(shareClip).start();
    actor.send(share('reel', 10, false));
    expect(actor.getSnapshot().context.copying).toBe(false);
    await settle();
    expect(makeShareCopy).not.toHaveBeenCalled();
    expect(shareToReel).toHaveBeenCalledWith(TAKE, { appId: '1234', stickerUri: STICKER });
  });

  it("draws a paid take's count running with the video into a copy for a Story, with no sticker", async () => {
    vi.mocked(measure).mockClear();
    vi.mocked(loadLiveCount).mockResolvedValueOnce(LIVE);
    const make = pendingMake();
    const actor = createActor(shareClip).start();
    actor.send(share('story', 43, false));
    await settle();
    expect(loadLiveCount).toHaveBeenCalledWith(TAKE, GOT);
    expect(actor.getSnapshot().value).toBe('placing');
    expect(actor.getSnapshot().context.placing).toEqual({
      take: TAKE,
      live: LIVE,
      card: { uri: PREVIEW, aspect: 0.6, natural: 0.8 },
      video: { width: 720, height: 960 },
      target: 'story',
    });
    expect(makeShareCopy).not.toHaveBeenCalled();
    const place = { x: 0.3, y: 0.5, width: 0.4 };
    actor.send({ type: 'place', place });
    await settle();
    expect(actor.getSnapshot().context.copying).toBe(true);
    expect(actor.getSnapshot().context.placing).not.toBeNull();
    expect(makeShareCopy).toHaveBeenCalledWith(
      TAKE,
      expect.anything(),
      { mark: false, keep: 20, card: { stats: STATS, named: true, live: { count: LIVE, place } } },
      expect.anything(),
      expect.anything(),
    );
    make.finish?.('file:///cache/shared/1.mp4');
    await settle();
    expect(makeSticker).not.toHaveBeenCalled();
    expect(measure).toHaveBeenCalledOnce();
    expect(shareToStory).toHaveBeenCalledWith('file:///cache/shared/1.mp4', {
      appId: '1234',
      stickerUri: undefined,
    });
  });

  it('sends nothing when the user cancels placing the card, and can share again', async () => {
    vi.mocked(loadLiveCount).mockResolvedValue(LIVE);
    const actor = createActor(shareClip).start();
    actor.send(share('reel', 10, false));
    await settle();
    actor.send({ type: 'cancel' });
    expect(actor.getSnapshot().value).toBe('idle');
    expect(actor.getSnapshot().context.placing).toBeNull();
    expect(makeShareCopy).not.toHaveBeenCalled();
    expect(shareToReel).not.toHaveBeenCalled();
    actor.send(share('reel', 10, false));
    await settle();
    expect(actor.getSnapshot().value).toBe('placing');
    vi.mocked(loadLiveCount).mockResolvedValue(null);
  });

  it('stops making the video when the user closes the placer, and sends nothing', async () => {
    vi.mocked(loadLiveCount).mockResolvedValue(LIVE);
    const make = pendingMake();
    const actor = createActor(shareClip).start();
    actor.send(share('story', 43, false));
    await settle();
    actor.send({ type: 'place', place: { x: 0.3, y: 0.5, width: 0.4 } });
    await settle();
    actor.send({ type: 'cancel' });
    expect(make.signal?.aborted).toBe(true);
    expect(actor.getSnapshot().value).toBe('idle');
    expect(actor.getSnapshot().context.placing).toBeNull();
    make.finish?.('file:///cache/shared/1.mp4');
    await settle();
    expect(shareToStory).not.toHaveBeenCalled();
    vi.mocked(loadLiveCount).mockResolvedValue(null);
  });

  it('sends the sticker when the count cannot be read, and never asks for it when free', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.mocked(loadLiveCount).mockRejectedValueOnce(new Error('not a trace'));
    const actor = createActor(shareClip).start();
    actor.send(share('reel', 10, false));
    await settle();
    expect(shareToReel).toHaveBeenCalledWith(TAKE, { appId: '1234', stickerUri: STICKER });

    pendingMake();
    vi.mocked(loadLiveCount).mockClear();
    actor.send(share('story', 10, true));
    await settle();
    expect(loadLiveCount).not.toHaveBeenCalled();
  });

  it('trims a paid take too long for a Story to its last 20 s, unmarked', async () => {
    pendingMake();
    const actor = createActor(shareClip).start();
    actor.send(share('story', 43, false));
    await settle();
    expect(actor.getSnapshot().value).toBe('making');
    expect(makeShareCopy).toHaveBeenCalledWith(
      TAKE,
      expect.anything(),
      { mark: false, keep: 20 },
      expect.anything(),
      expect.anything(),
    );
  });

  it('shares a paid take without its stats when the user turns them off', async () => {
    vi.mocked(loadLiveCount).mockResolvedValue(LIVE);
    pendingMake();
    const actor = createActor(shareClip).start();
    actor.send(share('story', 43, false));
    await settle();
    actor.send({ type: 'plain' });
    await settle();
    expect(makeShareCopy).toHaveBeenCalledWith(
      TAKE,
      expect.anything(),
      { mark: false, keep: 20 },
      expect.anything(),
      expect.anything(),
    );

    vi.mocked(makeShareCopy).mockClear();
    const reel = createActor(shareClip).start();
    reel.send(share('reel', 10, false));
    await settle();
    reel.send({ type: 'plain' });
    await settle();
    expect(makeShareCopy).not.toHaveBeenCalled();
    expect(makeSticker).not.toHaveBeenCalled();
    expect(shareToReel).toHaveBeenCalledWith(TAKE, { appId: '1234', stickerUri: undefined });
    vi.mocked(loadLiveCount).mockResolvedValue(null);
  });

  it('refuses a Reel under 3 s as filmed, and says so on its take', async () => {
    const actor = createActor(shareClip).start();
    actor.send(share('reel', 2, false));
    await settle();
    expect(actor.getSnapshot().value).toBe('idle');
    expect(actor.getSnapshot().context.problem).toEqual({ kind: 'short', path: TAKE });
    expect(makeShareCopy).not.toHaveBeenCalled();
    expect(shareToReel).not.toHaveBeenCalled();
  });

  it('closes the placer when the video cannot be made, and shows why on its take', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.mocked(loadLiveCount).mockResolvedValue(LIVE);
    const make = pendingMake();
    const actor = createActor(shareClip).start();
    actor.send(share('story', 43, false));
    await settle();
    actor.send({ type: 'place', place: { x: 0.3, y: 0.5, width: 0.4 } });
    await settle();
    make.fail?.(new Error('no encoder'));
    await settle();
    expect(actor.getSnapshot().value).toBe('idle');
    expect(actor.getSnapshot().context.placing).toBeNull();
    expect(actor.getSnapshot().context.problem).toEqual({ kind: 'make', path: TAKE });
    vi.mocked(loadLiveCount).mockResolvedValue(null);
  });

  it('opens the share sheet with the same file when Instagram is gone or fails', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.mocked(shareToReel).mockResolvedValueOnce('not-installed');
    const actor = createActor(shareClip).start();
    actor.send(share('reel', 10, false));
    await settle();
    expect(shareAsync).toHaveBeenCalledWith(TAKE, expect.anything());

    vi.mocked(shareToStory).mockRejectedValueOnce(new Error('no activity'));
    actor.send(share('story', 10, false));
    await settle();
    expect(shareAsync).toHaveBeenCalledTimes(2);
  });
});
