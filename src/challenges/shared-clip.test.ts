import { describe, expect, it, vi } from 'vite-plus/test';
import { createActor } from 'xstate';

import { makeSticker } from './share-card';
import { shareClip } from './shared-clip';

vi.mock('@/account/cloud-video', () => ({
  NoRoom: class extends Error {},
  isCloud: (uri: string) => uri.startsWith('https://cloud/'),
  shareableCopy: vi.fn(async (uri: string) =>
    uri.startsWith('https://cloud/') ? 'file:///cache/shared/reprepgo-2.mp4' : uri,
  ),
}));
vi.mock('./share-card', () => ({
  makeSticker: vi.fn(async () => STICKER),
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
const { shareableCopy, NoRoom } = await import('@/account/cloud-video');
const { isInstalled, shareToReel, shareToStory } = await import('reprepgo-instagram-share');

const TAKE = 'file:///documents/local/videos/set-1-0.mov';
const { STICKER } = vi.hoisted(() => ({ STICKER: 'file:///cache/shared/reprepgo-1.png' }));
const STATS = {
  set: 'SET 2 OF 4',
  exercise: 'push-ups',
  count: 18,
  goal: 20,
  hold: false,
  met: false,
  streak: 6,
};
const settle = () => new Promise((resolve) => setTimeout(resolve));
const share = (target: 'story' | 'reel' | 'more') =>
  ({ type: 'share', path: TAKE, target, stats: STATS }) as const;

describe('sharing a take', () => {
  it('sends the take as filmed through the share sheet, with no card', async () => {
    const actor = createActor(shareClip).start();
    actor.send(share('more'));
    await settle();
    expect(makeSticker).not.toHaveBeenCalled();
    expect(shareAsync).toHaveBeenCalledWith(
      TAKE,
      expect.objectContaining({ mimeType: 'video/quicktime' }),
    );
    expect(actor.getSnapshot().value).toBe('idle');
  });

  it('says a take swept from the phone is gone, and sends nothing', async () => {
    const actor = createActor(shareClip).start();
    const swept = 'file:///documents/local/videos/swept-0.mp4';
    actor.send({ ...share('story'), path: swept });
    await settle();
    expect(actor.getSnapshot().context.problem).toEqual({ kind: 'gone', path: swept });
    expect(shareToStory).not.toHaveBeenCalled();
  });
});

describe('sharing a take from the cloud', () => {
  it('sends a downloaded copy, and says when the download fails or the phone is full', async () => {
    const cloud = 'https://cloud/videos/set-1/0.mp4';
    const actor = createActor(shareClip).start();
    actor.send({ ...share('more'), path: cloud });
    await settle();
    expect(shareAsync).toHaveBeenLastCalledWith(
      'file:///cache/shared/reprepgo-2.mp4',
      expect.objectContaining({ mimeType: 'video/mp4' }),
    );

    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.mocked(shareableCopy).mockRejectedValueOnce(new Error('UnableToDownload 404'));
    actor.send({ ...share('more'), path: cloud });
    await settle();
    expect(actor.getSnapshot().context.problem).toEqual({ kind: 'download', path: cloud });

    vi.mocked(shareableCopy).mockRejectedValueOnce(new NoRoom('ENOSPC'));
    actor.send({ ...share('more'), path: cloud });
    await settle();
    expect(actor.getSnapshot().context.problem).toEqual({ kind: 'space', path: cloud });
  });
});

describe('sharing a take to Instagram', () => {
  it('still shares through the share sheet when the phone cannot say whether Instagram is there', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.mocked(isInstalled).mockRejectedValueOnce(new Error('no module'));
    const actor = createActor(shareClip).start();
    await settle();
    expect(actor.getSnapshot().context.instagram).toBeNull();
    actor.send(share('more'));
    await settle();
    expect(shareAsync).toHaveBeenCalledWith(TAKE, expect.anything());
  });

  it('knows whether Instagram is on the phone only once the phone has answered', async () => {
    const actor = createActor(shareClip).start();
    expect(actor.getSnapshot().context.instagram).toBeNull();
    await settle();
    expect(actor.getSnapshot().context.instagram).toBe(true);

    vi.mocked(isInstalled).mockResolvedValueOnce(false);
    const without = createActor(shareClip).start();
    await settle();
    expect(without.getSnapshot().context.instagram).toBe(false);
  });

  it('sends the take as filmed with its result on the sticker, to a Story or a Reel', async () => {
    const actor = createActor(shareClip).start();
    actor.send(share('story'));
    await settle();
    expect(makeSticker).toHaveBeenCalledWith(STATS);
    expect(shareToStory).toHaveBeenCalledWith(TAKE, { appId: '1234', stickerUri: STICKER });
    actor.send(share('reel'));
    await settle();
    expect(shareToReel).toHaveBeenCalledWith(TAKE, { appId: '1234', stickerUri: STICKER });
    expect(shareAsync).not.toHaveBeenCalled();
  });

  it('says a card that could not be drawn failed, sends nothing, and lets you try again', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.mocked(makeSticker).mockRejectedValueOnce(new Error('no surface'));
    const actor = createActor(shareClip).start();
    actor.send(share('story'));
    await settle();
    expect(actor.getSnapshot().context.problem).toEqual({ kind: 'make', path: TAKE });
    expect(shareToStory).not.toHaveBeenCalled();

    actor.send(share('story'));
    expect(actor.getSnapshot().context.problem).toBeNull();
    await settle();
    expect(shareToStory).toHaveBeenCalledOnce();
  });

  it('sends nothing when the viewer closes while the card is drawn', async () => {
    let draw = (_uri: string) => {};
    vi.mocked(makeSticker).mockReturnValueOnce(new Promise((resolve) => (draw = resolve)));
    const actor = createActor(shareClip).start();
    actor.send(share('story'));
    await settle();
    actor.stop();
    draw(STICKER);
    await settle();
    expect(shareToStory).not.toHaveBeenCalled();
  });

  it('opens the share sheet with the same file when Instagram is gone or fails', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.mocked(shareToReel).mockResolvedValueOnce('not-installed');
    const actor = createActor(shareClip).start();
    actor.send(share('reel'));
    await settle();
    expect(shareAsync).toHaveBeenCalledWith(TAKE, expect.anything());

    vi.mocked(shareToStory).mockRejectedValueOnce(new Error('no activity'));
    actor.send(share('story'));
    await settle();
    expect(shareAsync).toHaveBeenCalledTimes(2);
  });
});
