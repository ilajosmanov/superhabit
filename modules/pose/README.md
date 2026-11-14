# pose

The native pose detector: MediaPipe Pose Landmarker (tasks-vision 1.2.3, BlazePose GHUM full) as a Nitro
module that VisionCamera frame processors call, on Android (Kotlin) and iOS (Swift, MediaPipeTasksVision 1.0.1).

| File                                | Does                                                                    |
| ----------------------------------- | ----------------------------------------------------------------------- |
| `src/pose-landmarker.nitro.ts`      | the contract: `PoseLandmarker`, `PoseDetection` and their fields        |
| `src/landmarker.ts`                 | the package entry: `createPoseLandmarker()` and the types               |
| `src/joints.ts`                     | the 33 joint indices, plain data so Node tests can load it              |
| `android/…/HybridPoseLandmarker.kt` | runs MediaPipe on each frame and pushes a `PoseDetection` to `onResult` |
| `ios/HybridPoseLandmarker.swift`    | runs the same detector on upright BGRA frames with CoreMotion gravity   |
| `nitrogen/generated/`               | generated from the contract; never edit by hand                         |

Every detection carries, besides the points: `down` (gravity), `brightness` (mean luma 0..255 from a 32×32
grid of pixels), `inferenceMs` (the MediaPipe call alone), `frameWidth`/`frameHeight` (upright),
`rotation` (0/90/180/270 clockwise to upright) and `delegate` (`gpu`, or `cpu` when GPU creation or inference fails).
Three consecutive detection exceptions on GPU recreate the detector on CPU once. Three consecutive
exceptions on CPU, failed CPU creation, unsupported frames or missing gravity sensors call `onFailed`
once and stop detection. A successful detection resets the failure count.
Image landmarks carry `presence` when MediaPipe fills it; world landmarks never do.
A track that went wrong (an arm over the lens, then a step back) shows as a body standing on its
head, and MediaPipe follows it for seconds. Three such frames in a row, judged by gravity, restart the
search. A higher presence limit did the same job but dropped a deep pike on the phone, so that stays
at MediaPipe's 0.5.
Each frame is turned upright before MediaPipe sees it: given the sensor's sideways frame with a rotation
option it loses a standing person far more often, worst on the back camera.

After changing the contract, regenerate from this folder with the same Nitrogen as
`react-native-nitro-modules` (0.37.2): `vp dlx nitrogen@0.37.2`. Nitrogen rejects inline unions, so name
them (`PoseDelegate`). Then rebuild the app (`vp run android`, `vp run ios --device`).

On the phone, `adb logcat -s PoseLandmarker` prints every 5 s: fps, ms per frame, delegate, inference ms,
brightness, the nose's presence and `down`.

On iOS (`ios/HybridPoseLandmarker.swift`, MediaPipeTasksVision 1.0.1, the newest pod) the detector does
what Android's does: the BGRA frame is copied upright into one reused buffer (vImage), so landmarks come
in the exercises' axes, and the same on-its-head restart, presence, failure and timestamp rules apply.
The turn comes from the camera mount and the interface orientation, not VisionCamera's
`frame.orientation`, which flips between 90 and 270 in a portrait-locked workout. Front frames are
unmirrored, as on Android, so a turn alone gives the true scene; preview points are the raw buffer
point. Gravity comes from CoreMotion, negated to
Android's "up". Measured on an iPhone 13: the back camera in portrait. The front camera's turn follows
Apple's front-camera orientation table and is unmeasured (raise your right hand: joint 16 must rise),
as is landscape. Console.app
(category `PoseLandmarker`) shows `rotation: <deg>, front: <bool>` on each change, `body on its head,
searching afresh`, and the 5-second fps line.
