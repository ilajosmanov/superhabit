import * as Sentry from '@sentry/react-native';
import {
  Canvas,
  PaintStyle,
  Picture,
  Skia,
  StrokeCap,
  type SkCanvas,
  type SkPaint,
  type SkPoint,
} from '@shopify/react-native-skia';
import type { RefObject } from 'react';
import { Platform, StyleSheet } from 'react-native';
import { useDerivedValue, type SharedValue } from 'react-native-reanimated';
import {
  Camera,
  CommonResolutions,
  useAsyncRunner,
  useFrameOutput,
  useOrientation,
  type CameraOrientation,
  type CameraRef,
  type CameraVideoOutput,
} from 'react-native-vision-camera';
import type { PoseLandmarker } from 'reprepgo-pose';

import { skeleton, type Dot, type Segment } from './skeleton';
import { dark as colors } from '@/theme';

const RELAYOUT: Record<CameraOrientation, number> = { up: 0, right: -1, down: -2, left: -3 };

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

export function PoseCamera({
  cameraRef,
  landmarker,
  isActive,
  joints,
  highlight,
  tone,
  video,
  camera,
  showSkeleton,
  onReady,
  onVideoLost,
  onCameraFailed,
}: {
  cameraRef: RefObject<CameraRef | null>;
  landmarker: PoseLandmarker | null;
  isActive: boolean;
  joints: SharedValue<(SkPoint | null)[]>;
  highlight: SharedValue<readonly [number, number, number] | null>;
  tone: 'idle' | 'live' | 'noRep';
  video?: CameraVideoOutput;
  camera: 'front' | 'back';
  showSkeleton: boolean;
  onReady: () => void;
  onVideoLost: () => void;
  onCameraFailed: () => void;
}) {
  const asyncRunner = useAsyncRunner();
  // shortcut: VisionCamera 5.2.4's HybridPreviewView copies the view matrix before PreviewView applies a new
  // display rotation, so every orientation gets its own layout to force a second copy; drop once upstream fixes it.
  // shortcut: a 180° flip mid-take leaves the rest of that file upside down (CameraX sets the muxer
  // orientation once per file); roll a new take on the flip if people film that way.
  const relayout = RELAYOUT[useOrientation('interface') ?? 'up'];
  const frameOutput = useFrameOutput({
    targetResolution: CommonResolutions.VGA_4_3,
    pixelFormat: 'rgb',
    onFrame(frame) {
      'worklet';
      const accepted =
        landmarker !== null &&
        asyncRunner.runAsync(() => {
          'worklet';
          try {
            landmarker.detect(frame, camera === 'front');
          } catch (error) {
            console.error('[pose] frame processing failed', error);
          }
          frame.dispose();
        });
      if (!accepted) frame.dispose();
    },
  });

  const picture = useDerivedValue(() => {
    const recorder = Skia.PictureRecorder();
    const canvas = recorder.beginRecording();
    if (!showSkeleton) return recorder.finishRecordingAsPicture();
    const shape = skeleton(joints.get(), highlight.get());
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
    return recorder.finishRecordingAsPicture();
  });

  return (
    <Sentry.Mask style={StyleSheet.absoluteFill}>
      <Camera
        key={Platform.OS === 'ios' ? camera : undefined}
        ref={cameraRef}
        style={[StyleSheet.absoluteFill, { bottom: relayout }]}
        device={camera}
        isActive={isActive}
        orientationSource="interface"
        resizeMode="cover"
        outputs={video ? [frameOutput, video] : [frameOutput]}
        onPreviewStarted={onReady}
        // shortcut: any camera error drops video for the rest of the session, even after a flip to a camera
        // that might bind it; reset it (and the camcorder) if that matters.
        onError={(error) => {
          console.error('[camera]', error);
          if (video) onVideoLost();
          else onCameraFailed();
        }}
      />
      {showSkeleton && (
        <Canvas style={StyleSheet.absoluteFill} pointerEvents="none">
          <Picture picture={picture} />
        </Canvas>
      )}
    </Sentry.Mask>
  );
}
