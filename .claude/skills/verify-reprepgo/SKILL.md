---
name: verify-reprepgo
description: Drive the RepRepGo dev app (app.reprepgo.dev) on the owner's Android phone over adb the way a user does (deep links, taps by on-screen text, screenshots, the phone's SQLite) and prove a change works. Use before saying a UI or data change is ready to test, for "check it on the phone", or when a feature in features/ needs proof.
---

# Verify RepRepGo on the phone

The app is an Expo Android app. Two phones may be plugged in: the owner's personal Samsung S25 (`RFGL349HSXR`, the default `SERIAL`) and the Fairphone 6 test phone (`bb986447`, /e/OS, signed in with a Pro account); pass `SERIAL=bb986447` for the Fairphone. Every tap goes through `phone.sh`, which refuses unless the dev app is in front. Read `features/README.md` before driving a feature.

First proven end to end on 2026-11-19 on the S25 (fresh dev install, local account): doctor, the join-challenge journey, the tabs, the paywall, and Google sign-in → sign out → syncing stops → same-account resume; evidence in `~/.cache/reprepgo-verify/2026-11-19/`. Every feature file re-driven on 2026-11-21 on the Fairphone against main's Metro (signed in, Pro); evidence in `~/.cache/reprepgo-verify/2026-11-21/main/`.

Every Bash call that touches `adb` or the phone needs `dangerouslyDisableSandbox: true`; inside the sandbox adb sees no device.

## Launch

1. `adb devices` lists the phone you drive; set `SERIAL` when it is not the S25. A Wi-Fi adb entry (`<ip>:5555`) next to USB breaks bare adb: `adb disconnect`, or keep `SERIAL` set.
2. Is the dev app installed? `adb shell pm list packages --user 0 | grep app.reprepgo.dev`. If not, **stop and ask**: the owner installs builds themselves. Never install over the store app `app.reprepgo` and never drive it: it holds production data.
3. If Metro is already on 8081, it is the owner's: `phone.sh doctor` prints the checkout it serves. When that is the checkout under test, drive against it and do not stop it. When it is another worktree (the owner often runs one), you would be testing that worktree's code: ask the owner, and stop it only on their say. Otherwise start it from the checkout under test as a background task: `vp exec expo start --port 8081 > <scratchpad>/metro.log 2>&1`, record its PID, then `adb reverse tcp:8081 tcp:8081`. A native build (`vp run android --device RFGL349HSXR`) is only for native or app.json changes, and only when the owner asked.
4. Open the app: `.claude/skills/verify-reprepgo/phone.sh open` (bare `reprepgo://` opens Home).
5. Ready means usable: `phone.sh ui ready` lists `'Home'`, `'Challenges'`, `'League'`, `'Profile'` and no red box (`Unable to load script`). The first bundle after a Metro start takes 20–60 s; re-run `ui` instead of sleeping longer.

Teardown: stop only the Metro PID you started; `adb reverse --remove tcp:8081` only if you added it and the owner's Metro is not running. Leave the app installed and its data in place.

## Doctor

`.claude/skills/verify-reprepgo/phone.sh doctor` (read-only) prints: device state, dev app versionName, the foreground activity, Metro status (`packager-status:running`), the 8081 reverse, the app's `debug_http_host`, and which server Metro's environment points the app at (no `EXPO_PUBLIC_SERVER_URL` = staging.reprepgo.app).

Check the `checkout:` on the Metro line is the code you mean to test. `debug_http_host` set to this machine's own LAN IP (`ip -4 addr`) works without the reverse while phone and machine share a network that does not isolate clients. Bad signs: `debug_http_host` set to another IP or a tunnel host (it overrides adb reverse; fix with `adb shell run-as app.reprepgo.dev sed -i 's/<host>/localhost:8081/' shared_prefs/app.reprepgo.dev_preferences.xml`, force-stop, reopen); `reverse: none` after the phone dropped to Wi-Fi; Metro down. Code looks stale: `phone.sh reload`. A deleted or added route file never hot-reloads; reload.

Before trusting any result after an edit, confirm the edit reached the phone (a visible change, or a temporary `console.log` seen in `adb logcat -s ReactNativeJS`). The React Compiler can reject a component that `vp check` passed: `vp exec expo export --dev --platform android --output-dir <scratchpad>/export` must succeed before the phone is worth driving.

## Drive

`phone.sh` (in this folder, executable) wraps adb. Environment: `SERIAL` (default `RFGL349HSXR`), `PKG` (default `app.reprepgo.dev`), `OUT` (evidence folder, default `~/.cache/reprepgo-verify/<date>`), `WAIT` (seconds after a tap, default 1).

| Command                     | Does                                                                                                                                                                                                                                     |
| --------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `phone.sh open <path>`      | Opens `reprepgo://<path>` in the dev app, e.g. `open challenge/<id>`. Navigate by deep link, never by Back presses.                                                                                                                      |
| `phone.sh ui <name>`        | Saves the uiautomator tree to `$OUT/<name>.xml` and prints every text/description with its bounds. Look before you tap. Exit 5 when uiautomator cannot dump (the screen never goes idle while a video plays).                            |
| `phone.sh tap <text>`       | Taps the first node whose text or content description is exactly `<text>`. Exit 4 when absent.                                                                                                                                           |
| `phone.sh hold <text> [ms]` | Long-presses it (default 1200 ms; `Hold to start` needs 700).                                                                                                                                                                            |
| `phone.sh at <x> <y> [ms]`  | Taps (or long-presses for `ms`) at screen coordinates read from a screenshot. Only for controls with no dump: the playing session viewer, Android's own dialogs.                                                                         |
| `phone.sh drag <text> [dy]` | Drags from that node down by `dy` px (default 1200): closes sheets by their `Drag handle`. A negative `dy` scrolls the page up to reach nodes below the fold (`drag "DAY STREAK" -1000`).                                                |
| `phone.sh shot <name>`      | Screenshot to `$OUT/<name>.png`.                                                                                                                                                                                                         |
| `phone.sh db [name]`        | Copies the app's `reprepgo.db` (+ `-wal`, `-shm`) to `$OUT/db-<name>/`; read it with `sqlite3 -readonly`. Tables: `challenges`, `challenge_versions`, `runs`, `workouts`, `sets`, `streak_events`, `settings`, `outbox`, `sync_cursors`. |
| `phone.sh reload`           | Reloads the JS through Metro without touching the phone.                                                                                                                                                                                 |

All but `doctor` and `reload` exit 3 when another app is in front (the one exception is Android's Google account picker, `com.android.credentialmanager`, which the app opens in its own task for sign-in): a reload can drop the app to its first screen, and a blind tap then lands in the owner's other apps. Never chain taps on remembered coordinates; never `pm clear`. `tap` takes the first match in dump order, so a screen title with the same text as a tab (`Challenges` on the Challenges tab) wins over the tab; navigate with `open` there. Expo UI (Compose) controls carry their labels as text in the dump; Material Symbols icons appear as their `label` (`Edit challenge`, `Leave challenge`, `Back`). A dev-build LogBox toast can sit over the tab bar; a tab tap then opens the LogBox screen (`Log 1 of 1`, `Console Error`). Note the error for the report, `phone.sh tap Dismiss`, and move on by deep link (`open leaderboard`, `open`).

Server state (staging): `cd server && CLOUDFLARE_ENV=staging vp exec wrangler d1 execute reprepgo-staging --remote --json --command "<select>"` with the env from the repo-root `.env`; read-only selects only. Production D1/R2 are off limits without the owner's say.

## Evidence

Each proof goes in `$OUT` named `<feature-id>-<step>`: a `ui` dump and screenshot before the action, the same after, and a `db` copy (or D1 select) for any data change. Report the feature ID and entry point with each artifact.

- Drive the real user path: taps and deep links a user can reach, never a dev menu, test hook or direct DB write.
- Show the action and its result, not only the final screen; a saved row proves a save, a snackbar does not.
- The dev app syncs to staging. A proof of sync names the staging row it found.
- What the agent cannot do (counting reps in front of the camera) is reported as not verified, with the reason. Never substitute another path and call it verified.
- Buying Pro on the dev app is allowed (owner, 2026-11-22): the dev build uses RevenueCat's Test Store (`test_` key), so Paywall → Subscribe, yearly or monthly, charges no real money. Never buy on the store app `app.reprepgo`.

## Cleanup

Undo data you made through the UI (Leave a joined challenge, Archive a challenge you created) and list anything left behind in your report. Stop the Metro you started, unless the owner is about to use the app (it is their dev session too; say it is still running). If you changed a system setting (animation scales, `pointer_location`), restore it with `settings put ... 1.0` / `0`, never `settings delete`. Evidence in `~/.cache/reprepgo-verify/` stays.

## Release builds

Speed claims ("is it instant") need the release variant: `vp run android:preprod RFGL349HSXR` (same app id and data, embedded JS, no Metro; only when the owner asked for a build). Debug-build timings run 3–4x slower and are not evidence.
