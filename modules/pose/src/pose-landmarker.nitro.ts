import type { HybridObject } from 'react-native-nitro-modules';
import type { Frame } from 'react-native-vision-camera';

export interface PoseLandmark {
  x: number;
  y: number;
  z: number;
  visibility: number;
  presence?: number;
}

export interface PoseCameraPoint {
  x: number;
  y: number;
}

export interface PoseVector {
  x: number;
  y: number;
  z: number;
}

export type PoseDelegate = 'gpu' | 'cpu';

export interface PoseDetection {
  timestampMs: number;
  landmarks: PoseLandmark[];
  worldLandmarks: PoseLandmark[];
  down?: PoseVector;
  cameraLandmarks: PoseCameraPoint[];
  brightness: number;
  inferenceMs: number;
  frameWidth: number;
  frameHeight: number;
  rotation: number;
  delegate: PoseDelegate;
}

export interface PoseLandmarker extends HybridObject<{ android: 'kotlin'; ios: 'swift' }> {
  detect(frame: Frame, front: boolean): void;
  onResult: ((result: PoseDetection) => void) | undefined;
  onFailed: ((message: string) => void) | undefined;
  close(): void;
}
