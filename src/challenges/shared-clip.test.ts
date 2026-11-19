import { describe, expect, it, vi } from 'vite-plus/test';
import { createActor } from 'xstate';

import { loadLiveCount, type LiveCount } from './live-count';
import { makeSticker } from './share-card';
import { makeShareCopy } from './share-copy';
import { shareClip } from './shared-clip';

// The native boundaries: the Skia export and card, the file system, Instagram and the share sheet.
vi.mock('./share-copy', () => ({
  makeShareCopy: vi.fn(),
  measure: vi.fn(async () => ({ duration: 43, width: 720, height: 960 })),
}));
vi.mock('./share-card', () => ({
  makeSticker: vi.fn(async () => STICKER),
  makeLivePreview: vi.fn(async () => ({ uri: PREVIEW, aspect: 0.6, natural: 0.8 })),
}));
// No trace by default: the set's count can't be told, so the card goes as a sticker.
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
}));
const { shareAsync } = await import('expo-sharing');
const { isInstalled, shareToReel, shareToStory } = await import('reprepgo-instagram-share');

const TAKE = 'file:///documents/local/videos/set-1-0.mov';
// Hoisted: the card's fake hands it back.
const { STICKER, PREVIEW } = vi.hoisted(() => ({
  STICKER: 'file:///cache/shared/reprepgo-1.png',
  PREVIEW: 'file:///cache/shared/reprepgo-2.png',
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
const share = (target: 'story' | 'reel' | 'more', seconds: number, marked: boolean) =>
  ({ type: 'share', path: TAKE, seconds, marked, target, stats: STATS, got: GOT }) as const;

/** A make that waits for the test: `progress`, `finish` or `fail`; `signal` is what the machine aborts. */
function pendingMake() {
  const make: {
    signal?: AbortSignal;
    progress?: (done: number) => void;
    finish?: (uri: string) => void;
    fail?: (error: Error) => void;
  } = {};
  vi.mocked(makeShareCopy).mockImplementation(
    (_path, _options, signal, onDone) =>
      new Promise((resolve, reject) => {
        Object.assign(make, { signal, progress: onDone, finish: resolve, fail: reject });
      }),
  );
  return make;
}

describe('sharing a take', () => {
  it('draws the stats card into a copy for the share sheet, without our name when paid', async () => {
    const make = pendingMake();
    const actor = createActor(shareClip).start();
    actor.send(share('more', 10, false));
    expect(actor.getSnapshot().context.copying).toBe(true);
    expect(makeShareCopy).toHaveBeenCalledWith(
      TAKE,
      { mark: false, card: { stats: STATS, named: false } },
      expect.anything(),
      expect.anything(),
    );
    make.finish?.('file:///cache/shared/1.mp4');
    await settle();
    expect(makeSticker).not.toHaveBeenCalled();
    expect(shareAsync).toHaveBeenCalledWith(
      'file:///cache/shared/1.mp4',
      expect.objectContaining({ mimeType: 'video/mp4' }),
    );
    expect(actor.getSnapshot().value).toBe('idle');
  });

  it('sends a free take only once its copy is made, our name on the card, with progress meanwhile', async () => {
    const make = pendingMake();
    const actor = createActor(shareClip).start();
    actor.send(share('more', 10, true));
    expect(makeShareCopy).toHaveBeenCalledWith(
      TAKE,
      { mark: false, card: { stats: STATS, named: true } },
      expect.anything(),
      expect.anything(),
    );
    make.progress?.(0.4);
    expect(actor.getSnapshot().context.done).toBe(0.4);
    // The share button is off while it is made: a second press does nothing.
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

  it('cancels the make when the viewer closes, and shares nothing', async () => {
    const make = pendingMake();
    const actor = createActor(shareClip).start();
    actor.send(share('more', 10, true));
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
    make.fail?.(new Error('no encoder'));
    await settle();
    expect(actor.getSnapshot().context.problem).toBe('make');
    expect(shareAsync).not.toHaveBeenCalled();

    actor.send(share('more', 10, true));
    expect(actor.getSnapshot().context.problem).toBeNull();
    expect(makeShareCopy).toHaveBeenCalledTimes(2);
  });

  it('says a take swept from the phone is gone, and makes nothing', async () => {
    const actor = createActor(shareClip).start();
    actor.send({ ...share('story', 10, true), path: 'file:///documents/local/videos/swept-0.mp4' });
    await settle();
    expect(actor.getSnapshot().context.problem).toBe('gone');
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
    // Only the sticker is made: quick, so nothing says a video is being made.
    expect(actor.getSnapshot().context.copying).toBe(false);
    await settle();
    expect(makeShareCopy).not.toHaveBeenCalled();
    expect(shareToReel).toHaveBeenCalledWith(TAKE, { appId: '1234', stickerUri: STICKER });
  });

  it("draws a paid take's count running with the video into a copy for a Story, with no sticker", async () => {
    vi.mocked(loadLiveCount).mockResolvedValueOnce(LIVE);
    const make = pendingMake();
    const actor = createActor(shareClip).start();
    actor.send(share('story', 43, false));
    await settle();
    expect(loadLiveCount).toHaveBeenCalledWith(TAKE, GOT);
    // Nothing is made until the user places the card: the card as it ends, over the take's size.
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
    expect(makeShareCopy).toHaveBeenCalledWith(
      TAKE,
      { mark: false, keep: 20, card: { stats: STATS, named: true, live: LIVE, place } },
      expect.anything(),
      expect.anything(),
    );
    make.finish?.('file:///cache/shared/1.mp4');
    await settle();
    expect(makeSticker).not.toHaveBeenCalled();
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
      { mark: false, keep: 20 },
      expect.anything(),
      expect.anything(),
    );
  });

  it('refuses a Reel under 3 s', async () => {
    const actor = createActor(shareClip).start();
    actor.send(share('reel', 2, false));
    await settle();
    expect(actor.getSnapshot().value).toBe('idle');
    expect(shareToReel).not.toHaveBeenCalled();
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
