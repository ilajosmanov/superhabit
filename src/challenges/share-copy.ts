import {
  exportVideoComposition,
  getValidEncoderConfigurations,
  type FrameDrawer,
} from '@azzapp/react-native-skia-video';
import {
  ClipOp,
  Skia,
  TileMode,
  type SkCanvas,
  type SkFont,
  type SkImage,
  type SkImageFilter,
  type SkRRect,
} from '@shopify/react-native-skia';
import { createVideoPlayer } from 'expo-video';

import type { CardPlace } from './card-place';
import { countAt, countText, smoothAt, type LiveCount } from './live-count';
import {
  drawCard,
  drawLiveCard,
  fillBar,
  ICON_CROP,
  loadBrand,
  NAME,
  paint,
  type CardStats,
  type BarSlot,
  type CountSlot,
} from './share-card';
import { freshSharedClip } from '@/storage/set-files';

const FPS = 30;
const BIT_RATE = 3_000_000;
const CARD_WIDTH = 0.62;
const CARD_MARGIN = 0.05;

export type CopyOptions = {
  mark: boolean;
  keep?: number;
  card?: { stats: CardStats; named: boolean; live?: { count: LiveCount; place: CardPlace } };
};

type Placed = {
  image: SkImage;
  x: number;
  y: number;
  glass?: { shape: SkRRect; blur: SkImageFilter };
  live?: {
    count: LiveCount;
    slot: CountSlot;
    from: number;
    shift: readonly number[];
    bar: (BarSlot & { full: number }) | null;
  };
};

// shortcut: relies on patches/@azzapp__react-native-skia-video@0.10.1.patch (glFinish, or every frame comes out one
// late and the first black); drop it once upstream fixes the Android frame handoff.
export async function makeShareCopy(
  path: string,
  { mark, keep, card }: CopyOptions,
  signal: AbortSignal,
  onDone: (done: number) => void,
) {
  const { duration: whole, width, height } = await measure(path, signal);
  const duration = keep !== undefined && whole > keep ? keep : whole;
  let size = { width, height, frameRate: FPS, bitRate: BIT_RATE };
  let encoderName: string | undefined;
  if (process.env.EXPO_OS === 'android') ({ encoderName, ...size } = encoderFor(width, height));
  const short = Math.min(size.width, size.height);
  const placed = card && (await placeCard(card, size.width, size.height, whole - duration));
  try {
    const drawFrame = drawCopy(mark ? await loadMark(short) : undefined, placed);
    signal.throwIfAborted();
    const out = freshSharedClip();
    await exportVideoComposition({
      videoComposition: {
        duration,
        items: [
          {
            id: 'take',
            path: filePath(path),
            compositionStartTime: 0,
            startTime: whole - duration,
            duration,
          },
        ],
      },
      drawFrame,
      outPath: filePath(out.uri),
      width: size.width,
      height: size.height,
      frameRate: size.frameRate,
      bitRate: size.bitRate,
      encoderName,
      abortSignal: signal,
      onProgress: ({ framesCompleted, nbFrames }) =>
        onDone(Math.min(1, framesCompleted / nbFrames)),
    }).catch((error: unknown) => {
      if (out.exists) out.delete();
      throw error;
    });
    return out.uri;
  } finally {
    placed?.image.dispose();
    placed?.glass?.blur.dispose();
  }
}

export async function measure(path: string, signal: AbortSignal) {
  const player = createVideoPlayer(path);
  const subscriptions: { remove: () => void }[] = [];
  try {
    const duration = await new Promise<number>((resolve, reject) => {
      const cancel = () => reject(signal.reason);
      signal.addEventListener('abort', cancel, { once: true });
      const settle = (status: string, error?: { message: string }) => {
        if (status === 'readyToPlay') resolve(player.duration);
        if (status === 'error') reject(new Error(error?.message ?? 'the take did not load'));
      };
      subscriptions.push(
        { remove: () => signal.removeEventListener('abort', cancel) },
        player.addListener('sourceLoad', (loaded) => resolve(loaded.duration)),
        player.addListener('statusChange', ({ status, error }) => settle(status, error)),
      );
      settle(player.status);
      if (signal.aborted) cancel();
    });
    const [still] = await player.generateThumbnailsAsync(0);
    if (!still || !(duration > 0))
      throw new Error(`the take could not be measured (${duration} s)`);
    return { duration, width: still.width, height: still.height };
  } finally {
    for (const subscription of subscriptions) subscription.remove();
    player.release();
  }
}

const encoders = new Map<
  string,
  { encoderName: string; width: number; height: number; frameRate: number; bitRate: number }
>();
function encoderFor(width: number, height: number) {
  const key = `${width}x${height}`;
  const known = encoders.get(key);
  if (known) return known;
  const fit = getValidEncoderConfigurations(width, height, FPS, BIT_RATE)?.[0];
  if (!fit) throw new Error(`no encoder takes ${key}`);
  const { encoderName, frameRate, bitRate } = fit;
  const chosen = { encoderName, width: fit.width, height: fit.height, frameRate, bitRate };
  encoders.set(key, chosen);
  return chosen;
}

async function placeCard(
  { stats, named, live: chosen }: NonNullable<CopyOptions['card']>,
  wide: number,
  tall: number,
  from: number,
): Promise<Placed> {
  const short = Math.min(wide, tall);
  if (!chosen) {
    const image = await drawCard(stats, Math.round(short * CARD_WIDTH), named);
    const x = short * CARD_MARGIN;
    return { image, x, y: tall - image.height() - 2 * short * CARD_MARGIN };
  }
  const { count: live, place: at } = chosen;
  const end = live.value.at(-1) ?? 0;
  const widest = countText(live.hold, end);
  const x = at.x * wide;
  const y = at.y * tall;
  const drawn = await drawLiveCard(stats, Math.round(short * at.width), widest);
  const { image, count, corner } = drawn;
  const glass = {
    shape: Skia.RRectXY(Skia.XYWHRect(x, y, image.width(), image.height()), corner, corner),
    blur: Skia.ImageFilter.MakeBlur(corner / 2, corner / 2, TileMode.Clamp, null),
  };
  const room = count.font.measureText(widest).width;
  const shift = live.hold
    ? []
    : Array.from({ length: end + 1 }, (_, n) => room - count.font.measureText(String(n)).width);
  const slot = { ...count, x: x + count.x, y: y + count.y };
  const full = stats.goal === undefined ? 0 : stats.goal * (live.hold ? 1000 : 1);
  const bar = drawn.bar && { ...drawn.bar, x: x + drawn.bar.x, y: y + drawn.bar.y, full };
  return { image, x, y, glass, live: { count: live, slot, from, shift, bar } };
}

const filePath = (uri: string) => decodeURIComponent(uri.replace(/^file:\/\//, ''));

type Mark = { icon: SkImage; font: SkFont; unit: number };

async function loadMark(unit: number): Promise<Mark> {
  const { icon, sans } = await loadBrand();
  return { icon, font: Skia.Font(sans, unit * 0.034), unit };
}

function drawCopy(mark: Mark | undefined, card: Placed | undefined): FrameDrawer {
  const stamp = mark && stamper(mark);
  const plain = Skia.Paint();
  const live = card?.live;
  const glass = card?.glass;
  return ({ canvas, frames, width, height: tall, currentTime }) => {
    'worklet';
    const frame = frames.take;
    if (frame) {
      const image = Skia.Image.MakeImageFromNativeTextureUnstable(
        frame.texture,
        frame.width,
        frame.height,
      );
      const turned = frame.rotation % 180 !== 0;
      const w = turned ? tall : width;
      const h = turned ? width : tall;
      canvas.save();
      canvas.translate(width / 2, tall / 2);
      canvas.rotate(frame.rotation, 0, 0);
      canvas.drawImageRect(
        image,
        Skia.XYWHRect(0, 0, frame.width, frame.height),
        Skia.XYWHRect(-w / 2, -h / 2, w, h),
        plain,
      );
      canvas.restore();
      image.dispose();
    }
    stamp?.(canvas);
    if (glass) {
      canvas.save();
      canvas.clipRRect(glass.shape, ClipOp.Intersect, true);
      canvas.saveLayer(undefined, glass.shape.rect, glass.blur);
      canvas.restore();
      canvas.restore();
    }
    if (card) canvas.drawImage(card.image, card.x, card.y, plain);
    if (live) {
      const { count, slot, shift } = live;
      const now = countAt(count, live.from + currentTime);
      const paint = now >= count.litFrom ? slot.lit : slot.plain;
      const x = slot.x + (shift[now] ?? 0);
      canvas.drawText(countText(count.hold, now), x, slot.y, paint, slot.font);
      const { bar } = live;
      if (bar) fillBar(canvas, bar, smoothAt(count, live.from + currentTime) / bar.full);
    }
  };
}

function stamper({ icon, font, unit }: Mark) {
  const iconHeight = unit * 0.04;
  const iconWidth = (iconHeight * ICON_CROP.width) / ICON_CROP.height;
  const pad = unit * 0.016;
  const gap = unit * 0.01;
  const nameWidth = font.measureText(NAME).width;
  const height = iconHeight + 2 * pad;
  const capsule = Skia.RRectXY(
    Skia.XYWHRect(unit * 0.04, unit * 0.04, pad + iconWidth + gap + nameWidth + pad * 1.4, height),
    height / 2,
    height / 2,
  );
  const iconAt = Skia.XYWHRect(capsule.rect.x + pad, capsule.rect.y + pad, iconWidth, iconHeight);
  const { ascent, descent } = font.getMetrics();
  const nameX = iconAt.x + iconWidth + gap;
  const nameY = capsule.rect.y + height / 2 - (ascent + descent) / 2;
  const plain = Skia.Paint();
  const shade = paint('rgba(13, 14, 11, 0.6)');
  const chalk = paint('#F2F0E8');
  return (canvas: SkCanvas) => {
    'worklet';
    canvas.drawRRect(capsule, shade);
    canvas.drawImageRect(icon, ICON_CROP, iconAt, plain);
    canvas.drawText(NAME, nameX, nameY, chalk, font);
  };
}
