# Start a workout

From a joined challenge the user holds `Hold to start` to open the session. The app asks for the camera once, then counts reps from the camera and saves each set as it ends.

## Sub-features

- `workout-hold` opens the session after a 700 ms hold (`Hold to go again` once today is done).
- `workout-camera` asks for the camera (`Allow camera`, or `Open settings` after a denial) and offers `Back`.
- `workout-session` shows the live session screen with the camera feed and the body checklist.
- `workout-end` pauses, ends, and saves (`Done`) or discards the workout.
- `workout-reps` counts reps and saves sets (needs a person in front of the camera).
- `workout-recover` offers to save or discard an unfinished workout on the next launch.

## How to get to it (user POV)

- A joined challenge's page → `Hold to start`.
- A Home row for today's due challenge.

## Driving it with phone.sh

Preconditions:

- Baseline from the README; one challenge joined and due today (see [join-challenge](./join-challenge.md) or a challenge built in [build-challenge](./build-challenge.md)).
- The owner knows the camera will turn on.

- **Hold.** On the challenge page `adb logcat -c`, then `WAIT=4 phone.sh hold "Hold to start" 1200`. The session opens (landscape for floor exercises).
- **Camera.** First time only: `The camera is your referee`, `Allow camera`, `Android asks you next.`; tapping it opens Android's own dialog, where `phone.sh` refuses; screenshot it and ask the owner, or `phone.sh at <x> <y>` only on the owner's say. After a denial: `The camera is turned off` and `Open settings`.
- **Session.** `phone.sh ui session` shows `Pause. Pauses first; then resume or end`, `NOT RECORDING` or the recording state, the exercise, `Switch camera`, `Skeleton`, `Voice coach`, the goal (`Push-ups, 20 reps. …`) and the checklist (`Head and shoulders, out of frame`, `Hands, …`). `adb logcat -d -s PoseLandmarker:*` shows an fps line every ~5 s.
- **End.** `WAIT=2 phone.sh tap "Pause. Pauses first; then resume or end"`: `Paused`, `NOT COUNTING`, `Resume`, `Restart set`, `End workout`. `WAIT=3 phone.sh tap "End workout"` opens the finish screen (`0 clean reps…`, `TIME`, `NO-REPS`, `Done`). Ending already wrote an open `workouts` row with one `sets` row (`reps` 0).
- **Discard instead of saving.** With nothing counted, one system Back on the finish screen discards with no dialog (check the dev app is in front, then `adb -s $SERIAL shell input keyevent BACK`). `phone.sh db discarded`: the open workout and its set are gone. `Done` would save a zero-rep workout and sync it.

## Gotchas

- An agent cannot do reps. Rep counting and set saving are proven offline by the clip tests on recorded traces (`src/exercises/__fixtures__/traces/`, git-ignored; copy them in first) or by the owner on the phone. Report `workout-reps` as unverified on device.
- Nothing is written when the session opens; the `workouts` row comes with the first set.
- The top-left X only pauses. Back from the finish screen after something was counted asks `Discard this workout?` / `What you counted in it isn't kept.` / `Cancel` / `Discard`.
- Killing the app after a set was saved leaves an open workout; the next launch asks `Save your last workout?` / `It was left before Done. Save the sets you did, or discard them.` with `Save` / `Discard`. Resolve it before other checks.
- `Done` after the first workout can show the sharing consent sheet; see [profile](./profile.md).
- Android runs the pose model on the CPU only: on the S25 the GPU put the near arm on the head at push-up bottoms (19 of 281 wrist frames wrong against 2 of 286 on the CPU). iOS still tries the GPU first.
