import {
  loadData,
  Skia,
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

/** The push-up line inside the splash icon's 288 px square: the icon without its padding. */
export const ICON_CROP = Skia.XYWHRect(48, 99, 192, 110);
const NAME = 'reprepgo.app';

/** What a shared set got, as the replay shows it, and the streak it belongs to. */
export type CardStats = {
  /** "SET 2 OF 4", with the round when the session has rounds. */
  set: string;
  exercise: string;
  /** Reps, or whole seconds held. */
  count: number;
  /** The set's target; none for as many as you can. */
  goal?: number;
  hold: boolean;
  /** The goal was reached: the count is lit, as in the replay. */
  met: boolean;
  /** Days in your streak now; 0 leaves it off. */
  streak: number;
};

/** The card in words: its label, the exercise, the count and what it counts, the streak. */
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

/** The pieces our name is drawn with: the push-up line, Geist and Geist Mono. Loaded once. */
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
  // A failed load is tried again next time.
  brand.catch(() => (brand = null));
  return brand;
}

/**
 * The stats card as an image `width` px wide, its height from what it holds: the set, the exercise, the
 * count (amber when the goal was met) with its target, then the streak and, when `named`, our name.
 */
export async function drawCard(stats: CardStats, width: number, named: boolean): Promise<SkImage> {
  return (await paintCard(stats, width, named, null)).image;
}

/**
 * Where the live card's count goes and how it is drawn: its baseline's left end, its font, and the
 * paints for a count not lit yet and one lit (the goal met).
 */
export type CountSlot = { x: number; y: number; font: SkFont; plain: SkPaint; lit: SkPaint };

/**
 * The stats card for a video that draws its count as it changes: the card without the count, sized so
 * that `widest` (the count at its widest, its end) fits beside the target, and where to draw the count.
 */
export const drawLiveCard = (stats: CardStats, width: number, named: boolean, widest: string) =>
  paintCard(stats, width, named, widest);

/** The card, with its count drawn in, or (`widest` given) its place left for the video to draw. */
async function paintCard(stats: CardStats, width: number, named: boolean, widest: string | null) {
  const { icon, sans, mono } = await loadBrand();
  const text = cardText(stats);
  const u = width / 100;
  const pad = 6 * u;
  const inner = width - 2 * pad;
  const font = (face: SkTypeface, size: number) => Skia.Font(face, size);
  // A long name shrinks to fit on one line.
  const label = font(mono, 3.4 * u);
  const nameSize = 8 * u;
  const nameWide = font(sans, nameSize).measureText(text.name).width;
  const name = font(sans, nameWide > inner ? (nameSize * inner) / nameWide : nameSize);
  const unit = font(mono, 4 * u);
  // A live count is drawn at its widest's size; a stopwatch shrinks to fit beside its target.
  const shown = widest ?? text.count;
  const countSize = 30 * u;
  const countRoom = inner - 2 * u - unit.measureText(text.unit).width;
  const countWide = font(sans, countSize).measureText(shown).width;
  const count = font(
    sans,
    widest !== null && countWide > countRoom ? (countSize * countRoom) / countWide : countSize,
  );
  const foot = font(mono, 3.4 * u);
  const brandName = font(sans, 3.6 * u);

  // Top to bottom, each line by its own font's height (ascent is negative).
  const height = (f: SkFont) => {
    const { ascent, descent } = f.getMetrics();
    return descent - ascent;
  };
  const top = (f: SkFont) => -f.getMetrics().ascent;
  const labelY = pad + top(label);
  const nameY = labelY + label.getMetrics().descent + 2 * u + top(name);
  // The numeral by its own glyphs: a font's ascent leaves a gap above figures.
  const countBox = count.measureText(shown);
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
  if (widest === null)
    canvas.drawText(text.count, pad, countY, paint(text.lit ? colors.accent : colors.chalk), count);
  canvas.drawText(text.unit, pad + countBox.width + 2 * u, countY, paint(colors.soft), unit);
  if (footer) {
    canvas.drawRect(Skia.XYWHRect(pad, lineY, inner, Math.max(1, 0.25 * u)), paint(colors.faint));
    // Centred on the row by the font's own height.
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
  const slot: CountSlot = {
    x: pad,
    y: countY,
    font: count,
    plain: paint(colors.chalk),
    lit: paint(colors.accent),
  };
  return { image: surface.makeImageSnapshot(), count: slot };
}

/** Instagram's sticker: the card with our name, as a PNG in the shared cache; resolves to its uri. */
export async function makeSticker(stats: CardStats) {
  const image = await drawCard(stats, 1000, true);
  const file = freshSharedSticker();
  await file.write(image.encodeToBytes());
  return file.uri;
}
