# Start a workout

From a joined challenge the user holds `Hold to start` to open the session. The app asks for the camera once, shows how to set the phone up, then counts reps from the camera and saves each set.

## Sub-features

- `workout-hold` opens the session after a 700 ms hold (`Hold to go again` once today is done).
- `workout-camera` asks for the camera (`Allow camera`, or `Open settings` after a denial) and offers `Back`.
- `workout-session` shows the live session screen with the camera feed.
- `workout-reps` counts reps and saves sets (needs a person in front of the camera).
- `workout-recover` offers to continue an unfinished workout on the next launch.

## How to get to it (user POV)

- A joined challenge's page → `Hold to start`.
- A Home row for today's due challenge.

## Driving it with phone.sh

Preconditions:

- Baseline from the README; one challenge joined and due today (see [join-challenge](./join-challenge.md)).
- The owner knows the camera will turn on.

- **Hold.** On the challenge page `phone.sh hold "Hold to start" 1200`. The workout screen opens.
- **Camera.** If asked, `phone.sh ui camera` shows `Allow camera`; tapping it opens Android's own dialog (not the app; `phone.sh` refuses there, so tap the system button by bounds after a screenshot, or ask the owner).
- **Session.** `phone.sh shot session` shows the session screen. `adb logcat -s PoseLandmarker:*` shows `delegate: GPU` and fps lines.
- **Leave.** Leave with the session's own close control (read it from the dump). `phone.sh db after-workout`: a new `workouts` row for today; `sets` rows only if reps were done.

## Gotchas

- An agent cannot do reps. Rep counting and set saving are proven offline by the clip tests on recorded traces (`src/exercises/__fixtures__/traces/`, git-ignored; copy them in first) or by the owner on the phone. Report `workout-reps` as unverified on device.
- The camera dialog belongs to Android's permission controller, so the foreground guard refuses taps there by design.
- Killing the app mid-workout leaves an open workout; the next launch shows the recover prompt. Finish or discard it before other checks.
- Leaving after the first saved workout can show the sharing consent sheet; see [profile](./profile.md).
