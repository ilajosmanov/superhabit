import { afterEach, describe, expect, it, vi } from 'vite-plus/test';

import { makeShareCopy } from './share-copy';

type Listener = (payload: { duration?: number; status?: string }) => void;
const { player } = vi.hoisted(() => {
  const listeners = new Map<string, Listener>();
  return {
    player: {
      listeners,
      addListener(name: string, listener: Listener) {
        listeners.set(name, listener);
        return { remove: () => listeners.delete(name) };
      },
      status: 'loading',
      duration: 0,
      generateThumbnailsAsync: async () => [{ width: 720, height: 1280 }],
      release: vi.fn(),
    },
  };
});
const loaded = (duration: number) => player.listeners.get('sourceLoad')?.({ duration });
vi.mock('expo-video', () => ({ createVideoPlayer: vi.fn(() => player) }));
const { createVideoPlayer } = await import('expo-video');

vi.mock('@azzapp/react-native-skia-video', () => ({
  exportVideoComposition: vi.fn(async () => {}),
  getValidEncoderConfigurations: vi.fn(() => [
    { encoderName: 'c2.qti.avc.encoder', width: 704, height: 1264, frameRate: 30, bitRate: 6e6 },
  ]),
}));
const { exportVideoComposition } = await import('@azzapp/react-native-skia-video');

vi.mock('@shopify/react-native-skia', () => ({
  loadData: async () => ({}),
  Skia: {
    XYWHRect: (x: number, y: number, width: number, height: number) => ({ x, y, width, height }),
    RRectXY: (rect: unknown) => ({ rect }),
    Font: () => ({
      measureText: () => ({ width: 100 }),
      getMetrics: () => ({ ascent: -8, descent: 2 }),
    }),
    Paint: () => ({ setColor: () => {} }),
    Color: () => 0,
    ImageFilter: { MakeBlur: () => ({ dispose: () => {} }) },
  },
  ClipOp: { Intersect: 1 },
  TileMode: { Clamp: 0 },
}));

vi.mock('expo-file-system', () => {
  class Directory {
    static deleted: string[] = [];
    readonly uri: string;
    readonly exists = true;
    constructor(...parts: (string | { uri: string })[]) {
      this.uri = parts.map((part) => (typeof part === 'string' ? part : part.uri)).join('/');
    }
    create() {}
    delete() {
      Directory.deleted.push(this.uri);
    }
  }
  return { Paths: { cache: { uri: 'file:///cache' } }, Directory, File: Directory };
});
vi.mock('@/storage/account', () => ({ userId: () => 'local' }));
const { CARD } = vi.hoisted(() => ({
  CARD: { width: () => 200, height: () => 300, dispose: vi.fn() },
}));
vi.mock('./share-card', async (actual) => ({
  ...(await actual<typeof import('./share-card')>()),
  drawCard: vi.fn(async () => CARD),
  drawLiveCard: vi.fn(async () => ({
    image: CARD,
    count: {
      x: 20,
      y: 150,
      font: { measureText: (text: string) => ({ width: 10 * text.length }) },
      plain: 'chalk',
      lit: 'amber',
    },
    bar: { x: 20, y: 200, width: 100, height: 4, segments: 0, gap: 2, paint: 'amber' },
    corner: 16,
    natural: 0.5,
  })),
}));
const { drawCard, drawLiveCard } = await import('./share-card');

const TAKE = 'file:///documents/local/videos/set-1-0.mp4';
const MARKED = { mark: true };

afterEach(() => {
  player.listeners.clear();
  player.status = 'loading';
  delete process.env.EXPO_OS;
});

describe('making a copy of a take to share', () => {
  it('encodes the take at its own length and upright size, with an encoder named on Android', async () => {
    process.env.EXPO_OS = 'android';
    const made = makeShareCopy(TAKE, MARKED, new AbortController().signal, () => {});
    loaded(12);
    const uri = await made;
    expect(createVideoPlayer).toHaveBeenCalledWith(TAKE);
    expect(exportVideoComposition).toHaveBeenCalledWith(
      expect.objectContaining({
        videoComposition: expect.objectContaining({
          duration: 12,
          items: [
            expect.objectContaining({ path: '/documents/local/videos/set-1-0.mp4', duration: 12 }),
          ],
        }),
        width: 704,
        height: 1264,
        encoderName: 'c2.qti.avc.encoder',
        outPath: uri.replace('file://', ''),
      }),
    );
    expect(player.release).toHaveBeenCalled();
  });

  it('makes no file when cancelled while it prepares', async () => {
    const abort = new AbortController();
    const made = makeShareCopy(TAKE, MARKED, abort.signal, () => {});
    loaded(12);
    abort.abort();
    await expect(made).rejects.toThrow();
    expect(exportVideoComposition).not.toHaveBeenCalled();
    expect(player.release).toHaveBeenCalled();
  });

  it('deletes the half-made file when the export is cancelled or fails', async () => {
    const { File } = await import('expo-file-system');
    vi.mocked(exportVideoComposition).mockRejectedValueOnce(new Error('aborted'));
    const made = makeShareCopy(TAKE, MARKED, new AbortController().signal, () => {});
    loaded(12);
    await expect(made).rejects.toThrow('aborted');
    const out = vi.mocked(exportVideoComposition).mock.lastCall?.[0].outPath;
    expect(Reflect.get(File, 'deleted')).toEqual([expect.stringContaining('/cache/shared/')]);
    expect(out).toContain('/cache/shared/');
  });

  it('measures a take that was ready before it was asked', async () => {
    Object.assign(player, { status: 'readyToPlay', duration: 9 });
    await makeShareCopy(TAKE, MARKED, new AbortController().signal, () => {});
    expect(exportVideoComposition).toHaveBeenCalledWith(
      expect.objectContaining({ videoComposition: expect.objectContaining({ duration: 9 }) }),
    );
  });

  it('gives up on a take that fails to load', async () => {
    const made = makeShareCopy(TAKE, MARKED, new AbortController().signal, () => {});
    player.listeners.get('statusChange')?.({ status: 'error' });
    await expect(made).rejects.toThrow();
    expect(exportVideoComposition).not.toHaveBeenCalled();
  });

  it('keeps only the last seconds asked for, from the take as measured', async () => {
    const made = makeShareCopy(
      TAKE,
      { mark: true, keep: 20 },
      new AbortController().signal,
      () => {},
    );
    loaded(43.2);
    await made;
    expect(exportVideoComposition).toHaveBeenLastCalledWith(
      expect.objectContaining({
        videoComposition: {
          duration: 20,
          items: [expect.objectContaining({ startTime: expect.closeTo(23.2), duration: 20 })],
        },
      }),
    );
  });

  it('sends a take shorter than the limit whole', async () => {
    const made = makeShareCopy(
      TAKE,
      { mark: false, keep: 60 },
      new AbortController().signal,
      () => {},
    );
    loaded(12);
    await made;
    expect(exportVideoComposition).toHaveBeenLastCalledWith(
      expect.objectContaining({
        videoComposition: {
          duration: 12,
          items: [expect.objectContaining({ startTime: 0, duration: 12 })],
        },
      }),
    );
  });

  it('draws the mark on a free copy and none on a paid one', async () => {
    const drawn = async (mark: boolean) => {
      const made = makeShareCopy(TAKE, { mark }, new AbortController().signal, () => {});
      loaded(12);
      await made;
      const { drawFrame } = vi.mocked(exportVideoComposition).mock.lastCall?.[0] ?? {};
      const canvas = { drawRRect: vi.fn(), drawImageRect: vi.fn(), drawText: vi.fn() };
      if (drawFrame)
        Reflect.apply(drawFrame, undefined, [{ canvas, frames: {}, width: 720, height: 1280 }]);
      return canvas.drawText.mock.calls.map(([text]) => text);
    };
    expect(await drawn(true)).toEqual(['reprepgo.app']);
    expect(await drawn(false)).toEqual([]);
  });

  it('draws the stats card in the bottom-left corner, sized by the short side', async () => {
    const stats = {
      set: 'SET 1 OF 3',
      exercise: 'squats',
      count: 12,
      hold: false,
      met: true,
      streak: 0,
    };
    const made = makeShareCopy(
      TAKE,
      { mark: false, card: { stats, named: true } },
      new AbortController().signal,
      () => {},
    );
    loaded(12);
    await made;
    expect(drawCard).toHaveBeenCalledWith(stats, Math.round(720 * 0.62), true);
    const { drawFrame } = vi.mocked(exportVideoComposition).mock.lastCall?.[0] ?? {};
    const canvas = { drawImage: vi.fn(), drawText: vi.fn() };
    if (drawFrame)
      Reflect.apply(drawFrame, undefined, [{ canvas, frames: {}, width: 720, height: 1280 }]);
    expect(canvas.drawImage).toHaveBeenCalledWith(CARD, 36, 1280 - 300 - 72, expect.anything());
    expect(canvas.drawText).not.toHaveBeenCalled();
    expect(CARD.dispose).toHaveBeenCalledOnce();
  });

  it("draws a live card's count as it was at each frame, above Instagram's buttons", async () => {
    const stats = {
      set: 'SET 1 OF 3',
      exercise: 'squats',
      count: 12,
      goal: 10,
      hold: false,
      met: true,
      streak: 0,
    };
    const count = { hold: false, at: [3, 6, 31], value: [10, 11, 12], litFrom: 10 };
    const live = { count, place: { x: 0.05, y: 0.1, width: 0.16 } };
    const made = makeShareCopy(
      TAKE,
      { mark: false, keep: 20, card: { stats, named: true, live } },
      new AbortController().signal,
      () => {},
    );
    loaded(32);
    await made;
    expect(drawLiveCard).toHaveBeenLastCalledWith(stats, Math.round(720 * 0.16), '12');
    const { drawFrame } = vi.mocked(exportVideoComposition).mock.lastCall?.[0] ?? {};
    const canvas = {
      drawImage: vi.fn(),
      drawText: vi.fn(),
      drawRRect: vi.fn(),
      save: vi.fn(),
      restore: vi.fn(),
      clipRRect: vi.fn(),
      saveLayer: vi.fn(),
    };
    for (const currentTime of [0, 19.5, -15])
      if (drawFrame)
        Reflect.apply(drawFrame, undefined, [
          { canvas, frames: {}, width: 720, height: 1280, currentTime },
        ]);
    const top = 1280 * 0.1;
    expect(canvas.drawImage).toHaveBeenCalledWith(CARD, 36, top, expect.anything());
    expect(canvas.drawText.mock.calls).toEqual([
      ['11', 36 + 20, top + 150, 'amber', expect.anything()],
      ['12', 36 + 20, top + 150, 'amber', expect.anything()],
      ['0', 36 + 20 + 10, top + 150, 'chalk', expect.anything()],
    ]);
    const full = { rect: { x: 36 + 20, y: top + 200, width: 100, height: 4 } };
    expect(canvas.drawRRect.mock.calls).toEqual([
      [full, 'amber'],
      [full, 'amber'],
    ]);
  });

  it('draws the live card where the user placed it', async () => {
    player.generateThumbnailsAsync = async () => [{ width: 960, height: 1280 }];
    const stats = {
      set: 'SET 1 OF 1',
      exercise: 'squats',
      count: 1,
      hold: false,
      met: true,
      streak: 0,
    };
    const live = {
      count: { hold: false, at: [1], value: [1], litFrom: 1 },
      place: { x: 0.3, y: 0.4, width: 0.2 },
    };
    const made = makeShareCopy(
      TAKE,
      { mark: false, card: { stats, named: true, live } },
      new AbortController().signal,
      () => {},
    );
    loaded(5);
    await made;
    const { drawFrame } = vi.mocked(exportVideoComposition).mock.lastCall?.[0] ?? {};
    const canvas = {
      drawImage: vi.fn(),
      drawText: vi.fn(),
      drawRRect: vi.fn(),
      save: vi.fn(),
      restore: vi.fn(),
      clipRRect: vi.fn(),
      saveLayer: vi.fn(),
    };
    if (drawFrame)
      Reflect.apply(drawFrame, undefined, [
        { canvas, frames: {}, width: 960, height: 1280, currentTime: 2 },
      ]);
    expect(drawLiveCard).toHaveBeenLastCalledWith(stats, Math.round(960 * 0.2), '1');
    expect(canvas.drawImage).toHaveBeenCalledWith(CARD, 960 * 0.3, 1280 * 0.4, expect.anything());
    player.generateThumbnailsAsync = async () => [{ width: 720, height: 1280 }];
  });
});
