import { Canvas, Picture, Skia } from '@shopify/react-native-skia';
import { StyleSheet } from 'react-native';
import {
  useDerivedValue,
  useFrameCallback,
  useSharedValue,
  type SharedValue,
} from 'react-native-reanimated';

import { poseAt, type Box } from './replay-pose';
import { skeleton } from '@/components/skeleton';
import { drawSkeleton } from '@/components/skeleton-paint';
import type { ReplayTake } from '@/challenges/replay-trace';
import { tick, type Report, type Shown } from '@/challenges/video-clock';

export function ReplaySkeleton({
  take,
  uri,
  clock,
  box,
}: {
  take: ReplayTake;
  uri: string;
  clock: SharedValue<Report | null>;
  box: Box;
}) {
  const shown = useSharedValue<Shown | null>(null);
  useFrameCallback(({ timeSincePreviousFrame }) => {
    shown.set(tick(shown.get(), clock.get(), (timeSincePreviousFrame ?? 0) / 1000));
  });
  const picture = useDerivedValue(() => {
    const recorder = Skia.PictureRecorder();
    const canvas = recorder.beginRecording();
    const now = shown.get();
    if (now?.take === uri)
      drawSkeleton(canvas, skeleton(poseAt(take, now.time, box), null), 'live');
    return recorder.finishRecordingAsPicture();
  });
  return (
    <Canvas style={StyleSheet.absoluteFill} pointerEvents="none">
      <Picture picture={picture} />
    </Canvas>
  );
}
