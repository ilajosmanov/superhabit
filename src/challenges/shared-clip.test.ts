import { describe, expect, it, vi } from 'vite-plus/test';
import { createActor } from 'xstate';

import { makeShareCopy } from './share-copy';
import { shareClip } from './shared-clip';

// The native boundaries: the Skia export, the file system, Instagram and the share sheet.
vi.mock('./share-copy', () => ({ makeShareCopy: vi.fn() }));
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
const settle = () => new Promise((resolve) => setTimeout(resolve));
const share = (target: 'story' | 'reel' | 'more', seconds: number, marked: boolean) =>
  ({ type: 'share', path: TAKE, seconds, marked, target }) as const;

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
  it('sends a paid take as filmed, without making a copy', async () => {
    const actor = createActor(shareClip).start();
    actor.send(share('more', 10, false));
    await settle();
    expect(makeShareCopy).not.toHaveBeenCalled();
    expect(shareAsync).toHaveBeenCalledWith(
      TAKE,
      expect.objectContaining({ mimeType: 'video/quicktime' }),
    );
    expect(actor.getSnapshot().value).toBe('idle');
  });

  it('sends a free take only once the marked copy is made, with its progress meanwhile', async () => {
    const make = pendingMake();
    const actor = createActor(shareClip).start();
    actor.send(share('more', 10, true));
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

  it("opens a Story with the free take's marked copy and our App ID", async () => {
    const make = pendingMake();
    const actor = createActor(shareClip).start();
    actor.send(share('story', 10, true));
    expect(makeShareCopy).toHaveBeenCalledWith(
      TAKE,
      expect.objectContaining({ mark: true, keep: undefined }),
      expect.anything(),
      expect.anything(),
    );
    make.finish?.('file:///cache/shared/1.mp4');
    await settle();
    expect(shareToStory).toHaveBeenCalledWith('file:///cache/shared/1.mp4', { appId: '1234' });
    expect(shareAsync).not.toHaveBeenCalled();
  });

  it('sends a paid Reel that fits as filmed, with no copy made', async () => {
    const actor = createActor(shareClip).start();
    actor.send(share('reel', 10, false));
    await settle();
    expect(makeShareCopy).not.toHaveBeenCalled();
    expect(shareToReel).toHaveBeenCalledWith(TAKE, { appId: '1234' });
  });

  it('trims a paid take too long for a Story to its last 20 s, unmarked', () => {
    pendingMake();
    const actor = createActor(shareClip).start();
    actor.send(share('story', 43, false));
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
