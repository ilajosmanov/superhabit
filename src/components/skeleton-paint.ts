import {
  PaintStyle,
  Skia,
  StrokeCap,
  type SkCanvas,
  type SkPaint,
} from '@shopify/react-native-skia';

import type { Dot, Segment, Skeleton } from './skeleton';
import { dark as colors } from '@/theme';

export type Tone = 'idle' | 'live' | 'noRep';

function paint(color: string, opacity: number, stroke?: number): SkPaint {
  'worklet';
  const p = Skia.Paint();
  p.setAntiAlias(true);
  p.setColor(Skia.Color(color));
  p.setAlphaf(opacity);
  if (stroke !== undefined) {
    p.setStyle(PaintStyle.Stroke);
    p.setStrokeWidth(stroke);
    p.setStrokeCap(StrokeCap.Round);
  }
  return p;
}

function bones(
  canvas: SkCanvas,
  segs: readonly Segment[],
  width: number,
  color: string,
  opacity = 1,
) {
  'worklet';
  if (segs.length === 0) return;
  const half = width / 2;
  const p = paint(color, 1);
  if (opacity < 1) canvas.saveLayer(paint(color, opacity));
  for (const [a, b] of segs) {
    const length = Math.hypot(b.x - a.x, b.y - a.y);
    canvas.save();
    canvas.translate(a.x, a.y);
    canvas.rotate((Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI, 0, 0);
    const rect = { x: -half, y: -half, width: length + width, height: width };
    canvas.drawRRect({ rect, rx: half, ry: half }, p);
    canvas.restore();
  }
  if (opacity < 1) canvas.restore();
}

function dots(canvas: SkCanvas, all: readonly Dot[], fill: SkPaint, outline: SkPaint) {
  'worklet';
  for (const { x, y, r } of all) canvas.drawCircle(x, y, r, fill);
  for (const { x, y, r } of all) canvas.drawCircle(x, y, r, outline);
}

export function drawSkeleton(canvas: SkCanvas, shape: Skeleton, tone: Tone) {
  'worklet';
  const idle = tone === 'idle';
  const dot = idle ? colors.subtle : colors.accent;
  bones(canvas, shape.far, 3, colors.chalk, idle ? 0.3 : 0.45);
  bones(canvas, shape.near, 3, colors.chalk, idle ? 0.5 : 1);
  const limb = tone === 'noRep' ? colors.warn : colors.chalk;
  bones(canvas, shape.limb, idle ? 3 : 4, limb, idle ? 0.5 : 1);
  if (tone === 'live' && shape.arc) {
    const { x, y, r, start, sweep } = shape.arc;
    const oval = Skia.XYWHRect(x - r, y - r, r * 2, r * 2);
    canvas.drawArc(oval, start, sweep, false, paint(colors.accent, 1, 2.5));
  }
  const outline = paint(colors.ground, 1, 2.5);
  dots(canvas, shape.dots, paint(dot, 1), outline);
  dots(canvas, shape.limbDots, paint(tone === 'noRep' ? colors.warn : dot, 1), outline);
}
