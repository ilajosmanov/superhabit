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

import { startPlace, type CardPlace } from './card-place';
import { countAt, countText, smoothAt, type LiveCount } from './live-count';
import {
  drawCard,
  drawLiveCard,
  fillBar,
  ICON_CROP,
  loadBrand,
  type CardStats,
  type BarSlot,
  type CountSlot,
} from './share-card';
import { freshSharedClip } from '@/storage/set-files';

const FPS = 30;
/** About what the camera films at (~2.6 Mbps at 720p), so the copy is no bigger than the take. */
const BIT_RATE = 3_000_000;
/** The card's width and its margin from the video's edge, as parts of the video's short side. */
const CARD_WIDTH = 0.62;
const CARD_MARGIN = 0.05;

/**
 * What the copy is: with the mark or without (paid), only the take's last `keep` seconds if set, and the
 * stats card drawn in its bottom-left corner if given (`named`: with our name on it). With `live` the
 * smaller live card instead, its count running with the video, where `place` puts it (or where it starts).
 */
export type CopyOptions = {
  mark: boolean;
  keep?: number;
  card?: { stats: CardStats; named: boolean; live?: LiveCount; place?: CardPlace };
};

/** The card drawn into the copy, where it goes, and for a live one its count, from `from` s of the take. */
type Placed = {
  image: SkImage;
  x: number;
  y: number;
  /**
   * `shift`: per rep count, how far right it is drawn, so that reps end where the widest does. `bar`: the
   * progress toward the goal, full at `full` (the goal in the count's units); none without a goal.
   */
  /** A live card's glass: the video behind it, blurred inside its rounded edge. */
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
/**
 * The take's file again, upright, with the mark in its top-left corner unless `mark` is off and the stats
 * card at the bottom if given, cut to its last `keep` seconds when it runs longer; resolves to the new
 * file's uri.
 */
export async function makeShareCopy(
  path: string,
  { mark, keep, card }: CopyOptions,
  signal: AbortSignal,
  onDone: (done: number) => void,
) {
  const { duration: whole, width, height } = await measure(path, signal);
  // The end of the take: its last reps and the final count.
  const duration = keep !== undefined && whole > keep ? keep : whole;
  let size = { width, height, frameRate: FPS, bitRate: BIT_RATE };
  let encoderName: string | undefined;
  if (process.env.EXPO_OS === 'android') ({ encoderName, ...size } = encoderFor(width, height));
  const short = Math.min(size.width, size.height);
  const placed = card && (await placeCard(card, size.width, size.height, whole - duration));
  const drawFrame = drawCopy(mark ? await loadMark(short) : undefined, placed);
  // Cancelled while it prepared: start no export (and no file) nobody waits for.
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
    // The library runs ceil(nbFrames) frames, so the last one passes 1.
    onProgress: ({ framesCompleted, nbFrames }) => onDone(Math.min(1, framesCompleted / nbFrames)),
  });
  return out.uri;
}

/**
 * The file's length (s) and the size it is watched at, read by a player of its own: the replay's players
 * move on to other takes. Thumbnails come out upright on both platforms.
 */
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
      // Android loads the source before it is ready; iOS is ready first and loads the tracks later.
      subscriptions.push(
        { remove: () => signal.removeEventListener('abort', cancel) },
        player.addListener('sourceLoad', (loaded) => resolve(loaded.duration)),
        player.addListener('statusChange', ({ status, error }) => settle(status, error)),
      );
      // It may have got there before these listeners did.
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

/**
 * Android's encoder for this size, and the size, rate and bit rate it takes. The library crashes natively
 * without an encoder name (its issue #73). Asking tries every encoder on the phone, a slow synchronous
 * call, so each size is asked once: takes come in a portrait and a landscape one.
 */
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

/**
 * The stats card for a video `wide` × `tall` px, in its bottom-left corner: above the bottom edge by
 * twice the margin (players and share previews put controls there). Live, the smaller live card where
 * the user placed it; it leaves its count and bar to each frame, `from` s into the take.
 */
async function placeCard(
  { stats, named, live, place }: NonNullable<CopyOptions['card']>,
  wide: number,
  tall: number,
  from: number,
): Promise<Placed> {
  const short = Math.min(wide, tall);
  if (!live) {
    const image = await drawCard(stats, Math.round(short * CARD_WIDTH), named);
    const x = short * CARD_MARGIN;
    return { image, x, y: tall - image.height() - 2 * short * CARD_MARGIN };
  }
  const end = live.value.at(-1) ?? 0;
  const widest = countText(live.hold, end);
  // Not placed: where it starts, at its own width.
  const at = place ?? startPlace(wide, tall, (await drawLiveCard(stats, 100, widest)).natural);
  const x = at.x * wide;
  const y = at.y * tall;
  const drawn = await drawLiveCard(stats, Math.round(short * at.width), widest);
  const { image, count, corner } = drawn;
  const glass = {
    shape: Skia.RRectXY(Skia.XYWHRect(x, y, image.width(), image.height()), corner, corner),
    blur: Skia.ImageFilter.MakeBlur(corner / 2, corner / 2, TileMode.Clamp, null),
  };
  // Reps sit against their target like a scoreboard's; a stopwatch keeps its left edge.
  const room = count.font.measureText(widest).width;
  const shift = live.hold
    ? []
    : Array.from({ length: end + 1 }, (_, n) => room - count.font.measureText(String(n)).width);
  const slot = { ...count, x: x + count.x, y: y + count.y };
  const full = stats.goal === undefined ? 0 : stats.goal * (live.hold ? 1000 : 1);
  const bar = drawn.bar && { ...drawn.bar, x: x + drawn.bar.x, y: y + drawn.bar.y, full };
  return { image, x, y, glass, live: { count: live, slot, from, shift, bar } };
}

/** The library opens plain paths, not `file://` uris. */
const filePath = (uri: string) => decodeURIComponent(uri.replace(/^file:\/\//, ''));

type Mark = { icon: SkImage; font: SkFont; unit: number };

/** The mark's pieces for a video whose short side is `unit` px: the push-up line and the name in Geist. */
async function loadMark(unit: number): Promise<Mark> {
  const { icon, sans } = await loadBrand();
  return { icon, font: Skia.Font(sans, unit * 0.034), unit };
}

/**
 * Draws each frame upright, then the mark if given (a dark capsule holding the push-up line and our
 * address) and the stats card if given, where it is placed, with its count at that moment if live.
 */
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
      // iOS hands over the stored pixels and their rotation; Android turns them upright itself (0).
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
      // A new wrapper each frame over the same texture: free it now, not at the export runtime's GC.
      image.dispose();
    }
    stamp?.(canvas);
    if (glass) {
      // Frosted: what is behind the card, blurred, under its dark glass.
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
      // Each rep's segment fills over a short glide; a hold's bar runs with its clock.
      if (bar) fillBar(canvas, bar, smoothAt(count, live.from + currentTime) / bar.full);
    }
  };
}

/** Draws the mark, laid out once for the video's size. */
function stamper({ icon, font, unit }: Mark) {
  const NAME = 'reprepgo.app';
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
  // Centred on the capsule by the font's own height (ascent is negative).
  const nameY = capsule.rect.y + height / 2 - (ascent + descent) / 2;
  const plain = Skia.Paint();
  const shade = Skia.Paint();
  shade.setColor(Skia.Color('rgba(13, 14, 11, 0.6)'));
  const chalk = Skia.Paint();
  chalk.setColor(Skia.Color('#F2F0E8'));
  return (canvas: SkCanvas) => {
    'worklet';
    canvas.drawRRect(capsule, shade);
    canvas.drawImageRect(icon, ICON_CROP, iconAt, plain);
    canvas.drawText(NAME, nameX, nameY, chalk, font);
  };
}
