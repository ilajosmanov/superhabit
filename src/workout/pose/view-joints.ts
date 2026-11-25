import type { SkPoint } from '@shopify/react-native-skia';
import type { CameraRef } from 'react-native-vision-camera';
import type { PoseDetection } from 'reprepgo-pose';

import { JOINTS } from '@/components/skeleton';
import { inFrame } from '@/exercises/body/geometry';

export function toViewJoints(
  preview: Pick<CameraRef, 'convertCameraPointToViewPoint'> | null,
  result: PoseDetection,
  drawSkeleton: boolean,
): (SkPoint | null)[] {
  if (!drawSkeleton) return [];
  const none = () => Array.from({ length: JOINTS }, () => null);
  if (!preview) return none();
  try {
    return Array.from({ length: JOINTS }, (_, i) => {
      const point = result.cameraLandmarks[i];
      if (!point || !inFrame(result.landmarks[i])) return null;
      const view = preview.convertCameraPointToViewPoint(point);
      return Number.isFinite(view.x) && Number.isFinite(view.y) ? view : null;
    });
  } catch {
    return none();
  }
}
