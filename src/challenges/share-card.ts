import {
  loadData,
  Skia,
  type SkFont,
  type SkImage,
  type SkTypeface,
} from '@shopify/react-native-skia';
import geist from '@assets/fonts/Geist.ttf';
import geistMono from '@assets/fonts/GeistMono.ttf';
import splashIcon from '@assets/images/splash-icon.png';
import { t } from 'i18next';

import { capitalise } from '@/lib/text';
import { freshSharedSticker } from '@/storage/set-files';
import { dark as colors } from '@/theme';

const ICON_CROP = Skia.XYWHRect(48, 99, 192, 110);
const NAME = 'reprepgo.app';

function paint(color: string) {
  const p = Skia.Paint();
  p.setColor(Skia.Color(color));
  return p;
}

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
    unit:
      goal !== undefined
        ? t(hold ? 'challenges:card.ofGoalSeconds' : 'challenges:card.ofGoal', { goal })
        : hold
          ? t('challenges:card.sec')
          : t('challenges:card.reps'),
    streak: streak > 0 ? t('challenges:card.streak', { count: streak }) : null,
    lit: met,
  };
}

export const fittedSize = (size: number, wide: number, room: number) =>
  wide > room && wide > 0 ? (size * room) / wide : size;

type Brand = { icon: SkImage; sans: SkTypeface; mono: SkTypeface };
let brand: Promise<Brand> | null = null;
function loadBrand() {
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

async function drawCard(stats: CardStats, width: number): Promise<SkImage> {
  const { icon, sans, mono } = await loadBrand();
  const text = cardText(stats);
  const u = width / 100;
  const pad = 6 * u;
  const inner = width - 2 * pad;
  const font = (face: SkTypeface, size: number) => Skia.Font(face, size);
  const fit = (face: SkTypeface, size: number, words: string, room: number) =>
    font(face, fittedSize(size, font(face, size).measureText(words).width, room));
  const label = fit(mono, 3.4 * u, text.label, inner);
  const name = fit(sans, 8 * u, text.name, inner);
  const count = font(sans, 30 * u);
  const countWide = count.measureText(text.count).width;
  const unit = fit(mono, 4 * u, text.unit, inner - countWide - 2 * u);
  const brandName = font(sans, 3.6 * u);
  const brandWide =
    brandName.measureText(NAME).width + 1.5 * u + (4 * u * ICON_CROP.width) / ICON_CROP.height;
  const foot = fit(mono, 3.4 * u, text.streak ?? '', inner - brandWide - 3 * u);

  const height = (f: SkFont) => {
    const { ascent, descent } = f.getMetrics();
    return descent - ascent;
  };
  const top = (f: SkFont) => -f.getMetrics().ascent;
  const labelY = pad + top(label);
  const nameY = labelY + label.getMetrics().descent + 2 * u + top(name);
  const countBox = count.measureText(text.count);
  const countY = nameY + name.getMetrics().descent + 3 * u - countBox.y;
  const lineY = countY + 4 * u;
  const footRow = Math.max(height(foot), 4 * u);
  const footY = lineY + 4 * u + footRow / 2;
  const tall = Math.ceil(footY + footRow / 2 + pad);

  const surface = Skia.Surface.Make(Math.ceil(width), tall);
  if (!surface) throw new Error('no surface for the stats card');
  const canvas = surface.getCanvas();
  const corner = 5 * u;
  canvas.drawRRect(
    Skia.RRectXY(Skia.XYWHRect(0, 0, width, tall), corner, corner),
    paint('rgba(13, 14, 11, 0.82)'),
  );
  canvas.drawText(text.label, pad, labelY, paint(colors.soft), label);
  canvas.drawText(text.name, pad, nameY, paint(colors.chalk), name);
  canvas.drawText(text.count, pad, countY, paint(text.lit ? colors.accent : colors.chalk), count);
  canvas.drawText(text.unit, pad + countBox.width + 2 * u, countY, paint(colors.soft), unit);
  canvas.drawRect(Skia.XYWHRect(pad, lineY, inner, Math.max(1, 0.25 * u)), paint(colors.faint));
  const middle = (f: SkFont) => {
    const { ascent, descent } = f.getMetrics();
    return footY - (ascent + descent) / 2;
  };
  if (text.streak) canvas.drawText(text.streak, pad, middle(foot), paint(colors.accent), foot);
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
  surface.flush();
  return surface.makeImageSnapshot();
}

export async function makeSticker(stats: CardStats) {
  const image = await drawCard(stats, 1000);
  const file = freshSharedSticker();
  await file.write(image.encodeToBytes());
  image.dispose();
  return file.uri;
}
