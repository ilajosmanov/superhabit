import {
  loadData,
  PaintStyle,
  Skia,
  type SkRRect,
  type SkFont,
  type SkImage,
  type SkPaint,
  type SkTypeface,
} from '@shopify/react-native-skia';
import geist from '@assets/fonts/Geist.ttf';
import geistMono from '@assets/fonts/GeistMono.ttf';
import splashIcon from '@assets/images/splash-icon.png';

import { capitalise } from '@/lib/text';
import { freshSharedSticker } from '@/storage/set-files';
import { dark as colors } from '@/theme';

export const ICON_CROP = Skia.XYWHRect(48, 99, 192, 110);
const NAME = 'reprepgo.app';

export type CardStats = {
  set: string;
  exercise: string;
  count: number;
  goal?: number;
  hold: boolean;
  met: boolean;
  streak: number;
};

export function cardText({ set, exercise, count, goal, hold, met, streak }: CardStats) {
  return {
    label: set,
    name: capitalise(exercise),
    count: String(count),
    unit: goal !== undefined ? `/${goal}${hold ? 'S' : ''}` : hold ? 'SEC' : 'REPS',
    streak: streak > 0 ? `${streak} DAY STREAK` : null,
    lit: met,
  };
}

export type Brand = { icon: SkImage; sans: SkTypeface; mono: SkTypeface };
let brand: Promise<Brand> | null = null;
export function loadBrand() {
  brand ??= Promise.all([
    loadData(splashIcon, (data) => Skia.Image.MakeImageFromEncoded(data)),
    loadData(geist, (data) => Skia.Typeface.MakeFreeTypeFaceFromData(data)),
    loadData(geistMono, (data) => Skia.Typeface.MakeFreeTypeFaceFromData(data)),
  ]).then(([icon, sans, mono]) => {
    if (!icon || !sans || !mono) throw new Error('the brand could not be loaded');
    return { icon, sans, mono };
  });
  brand.catch(() => (brand = null));
  return brand;
}

export async function drawCard(stats: CardStats, width: number, named: boolean): Promise<SkImage> {
  const { icon, sans, mono } = await loadBrand();
  const text = cardText(stats);
  const u = width / 100;
  const pad = 6 * u;
  const inner = width - 2 * pad;
  const font = (face: SkTypeface, size: number) => Skia.Font(face, size);
  const label = font(mono, 3.4 * u);
  const nameSize = 8 * u;
  const nameWide = font(sans, nameSize).measureText(text.name).width;
  const name = font(sans, nameWide > inner ? (nameSize * inner) / nameWide : nameSize);
  const count = font(sans, 30 * u);
  const unit = font(mono, 4 * u);
  const foot = font(mono, 3.4 * u);
  const brandName = font(sans, 3.6 * u);

  const height = (f: SkFont) => {
    const { ascent, descent } = f.getMetrics();
    return descent - ascent;
  };
  const top = (f: SkFont) => -f.getMetrics().ascent;
  const labelY = pad + top(label);
  const nameY = labelY + label.getMetrics().descent + 2 * u + top(name);
  const countBox = count.measureText(text.count);
  const countY = nameY + name.getMetrics().descent + 3 * u - countBox.y;
  const footer = text.streak !== null || named;
  const lineY = countY + 4 * u;
  const footRow = Math.max(height(foot), 4 * u);
  const footY = lineY + 4 * u + footRow / 2;
  const tall = Math.ceil((footer ? footY + footRow / 2 : countY) + pad);

  const surface = Skia.Surface.Make(Math.ceil(width), tall);
  if (!surface) throw new Error('no surface for the stats card');
  const canvas = surface.getCanvas();
  const paint = (color: string) => {
    const p = Skia.Paint();
    p.setColor(Skia.Color(color));
    return p;
  };
  const corner = 5 * u;
  canvas.drawRRect(
    Skia.RRectXY(Skia.XYWHRect(0, 0, width, tall), corner, corner),
    paint('rgba(13, 14, 11, 0.82)'),
  );
  canvas.drawText(text.label, pad, labelY, paint(colors.soft), label);
  canvas.drawText(text.name, pad, nameY, paint(colors.chalk), name);
  canvas.drawText(text.count, pad, countY, paint(text.lit ? colors.accent : colors.chalk), count);
  canvas.drawText(text.unit, pad + countBox.width + 2 * u, countY, paint(colors.soft), unit);
  if (footer) {
    canvas.drawRect(Skia.XYWHRect(pad, lineY, inner, Math.max(1, 0.25 * u)), paint(colors.faint));
    const middle = (f: SkFont) => {
      const { ascent, descent } = f.getMetrics();
      return footY - (ascent + descent) / 2;
    };
    if (text.streak) canvas.drawText(text.streak, pad, middle(foot), paint(colors.accent), foot);
    if (named) {
      const iconHeight = 4 * u;
      const iconWidth = (iconHeight * ICON_CROP.width) / ICON_CROP.height;
      const nameX = width - pad - brandName.measureText(NAME).width;
      const iconAt = Skia.XYWHRect(
        nameX - 1.5 * u - iconWidth,
        footY - iconHeight / 2,
        iconWidth,
        iconHeight,
      );
      canvas.drawImageRect(icon, ICON_CROP, iconAt, Skia.Paint());
      canvas.drawText(NAME, nameX, middle(brandName), paint(colors.chalk), brandName);
    }
  }
  surface.flush();
  return surface.makeImageSnapshot();
}

export type CountSlot = { x: number; y: number; font: SkFont; plain: SkPaint; lit: SkPaint };
export type BarSlot<P = SkPaint> = {
  x: number;
  y: number;
  width: number;
  height: number;
  segments: number;
  gap: number;
  paint: P;
};

const MOST_SEGMENTS = 12;

const clock = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

export function fillBar<P>(
  canvas: { drawRRect(rect: SkRRect, paint: P): void },
  bar: BarSlot<P>,
  part: number,
) {
  'worklet';
  const { x, y, width, height, segments, gap, paint } = bar;
  const done = Math.min(1, Math.max(0, part));
  const round = height / 2;
  if (segments === 0) {
    if (done > 0)
      canvas.drawRRect(
        Skia.RRectXY(Skia.XYWHRect(x, y, width * done, height), round, round),
        paint,
      );
    return;
  }
  const each = (width - gap * (segments - 1)) / segments;
  const lit = done * segments;
  for (let i = 0; i < segments && i < lit; i++) {
    const filled = Math.min(1, lit - i) * each;
    canvas.drawRRect(
      Skia.RRectXY(Skia.XYWHRect(x + i * (each + gap), y, filled, height), round, round),
      paint,
    );
  }
}

const GLASS = 'rgba(13, 14, 11, 0.62)';
const QUIET = 'rgba(242, 240, 232, 0.75)';
const GOAL = 'rgba(242, 240, 232, 0.5)';
const TRACK = 'rgba(242, 240, 232, 0.18)';
const WARM = 'rgba(242, 181, 68, 0.8)';

const LIVE = {
  pad: 7,
  label: 6,
  tracking: 0.8,
  count: 20,
  slash: 1,
  bar: 2.4,
  barGap: 1.4,
  segment: 4,
  icon: 4,
  name: 5.2,
  corner: 8,
  least: 46,
} as const;

export async function drawLiveCard(stats: CardStats, width: number, widest: string) {
  const { icon, sans, mono } = await loadBrand();
  const { hold, goal } = stats;

  const M = 10;
  const name = stats.exercise.toUpperCase();
  const chars = Array.from({ length: name.length }, (_, i) => name.charAt(i));
  const spaced = (f: SkFont, unit: number) =>
    chars.reduce(
      (sum, ch) => sum + f.measureText(ch).width + LIVE.tracking * unit,
      -LIVE.tracking * unit,
    );
  const goalText = goal === undefined ? '' : `/${hold ? clock(goal) : goal}`;
  const iconWide = (LIVE.icon * ICON_CROP.width) / ICON_CROP.height;
  const segments = goal !== undefined && !hold && goal <= MOST_SEGMENTS ? goal : 0;
  const measureAt = (unit: number) => {
    const count = Skia.Font(sans, LIVE.count * unit);
    const label = Skia.Font(mono, LIVE.label * unit);
    const brandName = Skia.Font(sans, LIVE.name * unit);
    const countWide = count.measureText(widest).width;
    const goalWide = goalText ? LIVE.slash * unit + count.measureText(goalText).width : 0;
    return { count, label, brandName, countWide, goalWide };
  };
  const m = measureAt(M);
  const content = Math.max(
    LIVE.least,
    spaced(m.label, M) / M,
    (m.countWide + m.goalWide) / M,
    iconWide + 1.5 + m.brandName.measureText(NAME).width / M,
    segments * LIVE.segment + Math.max(0, segments - 1) * LIVE.barGap,
  );
  const natural = content + 2 * LIVE.pad;
  const u = width / natural;
  const { count, label, brandName, countWide } = measureAt(u);
  const pad = LIVE.pad * u;
  const inner = width - 2 * pad;

  const labelY = pad - label.getMetrics().ascent;
  const countBox = count.measureText(widest);
  const countY = labelY + 4.5 * u - countBox.y;
  const barHeight = LIVE.bar * u;
  const barY = countY + 5.5 * u;
  const iconHeight = LIVE.icon * u;
  const brandY = (goal === undefined ? countY : barY + barHeight) + 5 * u + iconHeight / 2;
  const tall = Math.ceil(brandY + iconHeight / 2 + pad);

  const surface = Skia.Surface.Make(Math.ceil(width), tall);
  if (!surface) throw new Error('no surface for the live card');
  const canvas = surface.getCanvas();
  const paint = (color: string) => {
    const p = Skia.Paint();
    p.setColor(Skia.Color(color));
    return p;
  };
  const corner = LIVE.corner * u;
  canvas.drawRRect(Skia.RRectXY(Skia.XYWHRect(0, 0, width, tall), corner, corner), paint(GLASS));
  const edge = paint('rgba(242, 240, 232, 0.14)');
  edge.setStyle(PaintStyle.Stroke);
  edge.setStrokeWidth(Math.max(1, 0.4 * u));
  canvas.drawRRect(
    Skia.RRectXY(Skia.XYWHRect(0.5, 0.5, width - 1, tall - 1), corner, corner),
    edge,
  );

  const quiet = paint(QUIET);
  let at = pad;
  for (const ch of chars) {
    canvas.drawText(ch, at, labelY, quiet, label);
    at += label.measureText(ch).width + LIVE.tracking * u;
  }
  if (goalText)
    canvas.drawText(goalText, pad + countWide + LIVE.slash * u, countY, paint(GOAL), count);

  let bar: BarSlot | null = null;
  if (goal !== undefined) {
    bar = {
      x: pad,
      y: barY,
      width: inner,
      height: barHeight,
      segments,
      gap: LIVE.barGap * u,
      paint: paint(colors.accent),
    };
    fillBar(canvas, { ...bar, paint: paint(TRACK) }, 1);
  }

  const iconWidth = iconWide * u;
  const mark = Skia.Paint();
  mark.setAlphaf(0.75);
  canvas.drawImageRect(
    icon,
    ICON_CROP,
    Skia.XYWHRect(pad, brandY - iconHeight / 2, iconWidth, iconHeight),
    mark,
  );
  const { ascent, descent } = brandName.getMetrics();
  canvas.drawText(
    NAME,
    pad + iconWidth + 1.5 * u,
    brandY - (ascent + descent) / 2,
    quiet,
    brandName,
  );
  surface.flush();
  const slot: CountSlot = {
    x: pad,
    y: countY,
    font: count,
    plain: paint(WARM),
    lit: paint(colors.accent),
  };
  return { image: surface.makeImageSnapshot(), count: slot, bar, corner, natural: natural / 100 };
}

export async function makeLivePreview(stats: CardStats, widest: string, done: number) {
  const { image, count, bar, natural } = await drawLiveCard(stats, 600, widest);
  const surface = Skia.Surface.Make(image.width(), image.height());
  if (!surface) throw new Error('no surface for the live card');
  const canvas = surface.getCanvas();
  canvas.drawImage(image, 0, 0, Skia.Paint());
  canvas.drawText(widest, count.x, count.y, stats.met ? count.lit : count.plain, count.font);
  if (bar) fillBar(canvas, bar, done);
  surface.flush();
  const file = freshSharedSticker();
  await file.write(surface.makeImageSnapshot().encodeToBytes());
  return { uri: file.uri, aspect: image.height() / image.width(), natural };
}

export async function makeSticker(stats: CardStats) {
  const image = await drawCard(stats, 1000, true);
  const file = freshSharedSticker();
  await file.write(image.encodeToBytes());
  return file.uri;
}
