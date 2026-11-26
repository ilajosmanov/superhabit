import * as Sentry from '@sentry/react-native';
import { Canvas, Picture, Skia, type SkPoint } from '@shopify/react-native-skia';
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
import { scheduleOnRN } from 'react-native-worklets';
import type { PoseLandmarker } from 'reprepgo-pose';

import { skeleton } from '@/components/skeleton';
import { drawSkeleton, type Tone } from '@/components/skeleton-paint';
import { fail } from '@/lib/log';

const RELAYOUT: Record<CameraOrientation, number> = { up: 0, right: -1, down: -2, left: -3 };

let frameFailureSeen = false;

function frameFailed(error: string) {
  if (frameFailureSeen) return;
  frameFailureSeen = true;
  fail('pose', 'frame processing failed', error);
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
  tone: Tone;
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
            scheduleOnRN(frameFailed, String(error));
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
    drawSkeleton(canvas, skeleton(joints.get(), highlight.get()), tone);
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
          fail('camera', video ? 'video stopped' : 'camera failed', error);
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
