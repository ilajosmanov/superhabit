# RepRepGo

A sports challenge and habit-tracking app built with Expo and React Native: the phone's camera counts your reps. Android first; iOS runs too.

| Folder     | Holds                                                                                                                                                                                                                                                                                                                                                                                                                          |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `src/`     | The app. `CODING_STANDARDS.md` says how it is laid out (layers, where a file goes, what a useful test is); `AGENTS.md` holds the tooling and React rules.                                                                                                                                                                                                                                                                      |
| `server/`  | The Cloudflare Worker the app signs in to and syncs with. See [`server/README.md`](server/README.md).                                                                                                                                                                                                                                                                                                                          |
| `modules/` | Native modules: `pose` (pose detector) and `gzip-file` (Nitro), `display-corners` and `instagram-share` (Expo modules), on Android and iOS; `backup-exclusion` (Expo module, iOS only). `instagram-share` opens Instagram's Story or Reel editor with a video; every share carries `app.json`'s `extra.metaAppId` (a live Meta app), and iOS needs `instagram-stories` and `instagram-reels` in `LSApplicationQueriesSchemes`. |
| `plugins/` | Our Expo config plugins.                                                                                                                                                                                                                                                                                                                                                                                                       |
| `patches/` | pnpm patches for installed packages.                                                                                                                                                                                                                                                                                                                                                                                           |

## Android setup

Requires Node.js 22.18+, [Vite+](https://viteplus.dev) (`vp`, which runs pnpm under the hood), JDK 17, and the Android SDK command-line tools. Set `JAVA_HOME` and `ANDROID_HOME`, and add the SDK tools to `PATH`. Install the Android packages:

```bash
android sdk install platform-tools platforms/android-37.0 build-tools/37.0.0 ndk/27.1.12297006
```

Enable USB debugging on the phone, connect it, authorize the computer, then from the project directory:

```bash
vp install
adb devices
vp run android                     # or: vp run android --device <serial>
```

### Reaching Metro

The phone reaches Metro at `localhost:8081` through the USB cable, so changing networks doesn't break it. `vp run android` sets up that forward, but it's lost when adb restarts or the cable reconnects. If the app can't reach Metro or the JS debugger finds nothing:

```bash
adb reverse tcp:8081 tcp:8081
```

If the app hangs on the splash screen after a network change, it is still looking for Metro at an old Wi-Fi address (logcat: `failed to connect to /<ip> (port 8081)`). Set it back to `localhost:8081` in the dev menu (Settings → Debug server host), or from the laptop, then restart the app:

```bash
adb shell "run-as app.reprepgo.dev sed -i 's/<old-ip>:8081/localhost:8081/' shared_prefs/app.reprepgo.dev_preferences.xml"
```

If USB keeps dropping, use Wi-Fi: in the dev menu (shake the phone) set Settings → Debug server host to `<laptop-ip>:8081` (`ip -br addr`). Phone and laptop must share a network that lets clients reach each other, with port 8081 open in the firewall. Update the host when the laptop's IP changes.

## iOS setup

Needs a Mac with Xcode (and its command-line tools) and CocoaPods. A free Apple ID signs the dev app: add it in Xcode → Settings → Accounts, connect the iPhone, trust the Mac, and turn on Developer Mode on the phone (Settings → Privacy & Security). Then:

```bash
vp install
vp exec expo prebuild --platform ios --clean   # first time, and after app.json, app.config.ts, plugins/ or native module changes
vp run ios --device                            # pick the iPhone from the list
```

The first build asks Xcode to pick a team for signing: choose your Apple ID's personal team. The phone reaches Metro over Wi-Fi, so iPhone and Mac must share a network that lets clients reach each other. The pose detector logs to Console.app under category `PoseLandmarker`.

## Development

Expo and Metro run the app; Vite+ handles packages, checks, and logic tests:

```bash
vp run start           # development server
vp run verify          # typecheck, lint, formatting and tests; the pre-push hook runs it too
vp check               # formatting, lint, and type checks
vp check --fix         # apply formatting and safe lint fixes
vp run typecheck       # TypeScript: the app as Android and as iOS resolves it (`.ios.tsx` twins), and the server
vp run lint:kt         # ktlint on the native modules (fmt:kt to fix)
vp exec expo export --dev --platform android --output-dir /tmp/bundle   # fails on a screen the React Compiler can't compile (vp check doesn't)
vp test run            # logic tests (vp test watch to watch)
```

`vp run verify` runs the typecheck, `vp check`, ktlint, and the tests, in that order. CI
(`.github/workflows/ci.yml`) also checks the [account-writes model](.claude/skills/check-account-writes/SKILL.md)
and the [video-removal model](.claude/skills/check-video-removals/SKILL.md). Each skill's `check.sh` runs
the current model and replays the earlier bug with Java 17+.

Screens live in `src/app/`. Rebuild with `vp run android` after changing native dependencies or native module code. After changing `app.json`, `app.config.ts` or `plugins/` (a permission, a font, the backup rules), regenerate the native project first: `vp run android` only generates `android/` when it is missing.

```bash
vp exec expo prebuild --platform android --clean
vp run android
```

`android/` is generated and git-ignored: never edit it by hand. Add SDK packages with `vp exec expo install <package>`, others with `vp add <package>`. When upgrading Vite+, align the Vite alias and Vitest pin in `pnpm-workspace.yaml` with `vp toolchain`.

Styles use NativeWind v5 RC and Tailwind v4, configured in `metro.config.js`, `postcss.config.mjs`, and `src/global.css`. Keep the pinned NativeWind and `react-native-css` RC versions paired when upgrading.

Logic tests sit beside their source as `src/**/*.test.ts` and import from `vite-plus/test`. They cover plain TypeScript; native UI and camera behaviour need testing on a device.

The [workout decision model](.claude/skills/check-workout-decision/SKILL.md) checks what happens when Done and Discard arrive in either order or a database write fails.

### Recorded traces for the counter tests

The counters are tested against real recorded sets in `src/exercises/__fixtures__/traces/`. That folder is git-ignored (the clips' licences vary), and without it those tests skip and the suite still shows green. Ask the owner for it before trusting a green run of a counter change.

## Two apps: dev and store

`app.config.ts` builds two apps that install side by side:

|             | RepRepGo Dev                   | RepRepGo                          |
| ----------- | ------------------------------ | --------------------------------- |
| Package     | `app.reprepgo.dev`             | `app.reprepgo`                    |
| Built by    | `vp run android` (default)     | EAS, `APP_VARIANT=production`     |
| Signing key | debug keystore                 | EAS upload key, re-signed by Play |
| Sentry      | off                            | on                                |
| Server      | `https://staging.reprepgo.app` | `https://reprepgo.app`            |

Both share the `reprepgo://` link scheme, so open a deep link with `adb shell am start -p app.reprepgo.dev ...`.

## The server, accounts and keys

The app picks its Worker by variant (`src/account/server.ts`): the store app production, the dev app staging, whose data can be wiped. A production build needs nothing extra: `eas build --platform android --profile production` sets `APP_VARIANT=production`, and that build talks to `https://reprepgo.app`. `EXPO_PUBLIC_SERVER_URL` overrides the choice, read when Metro starts or a release is built: `EXPO_PUBLIC_SERVER_URL=http://localhost:8787 vp run start` for your own Worker, `EXPO_PUBLIC_SERVER_URL=https://reprepgo.app vp run android:preprod` for a local release build against production. A dev app moved to another server keeps the old one's session and data: clear its app data first.

One git-ignored `.env` in the repo root holds local credentials. Ask the owner for the values; never commit them:

- `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`: deploying the Worker and migrating its database.
- `OPENCODE_API_KEY`: the coach's model calls through opencode's gateway (a local Worker and the evals).
- `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`: the Web OAuth client.
- `SENTRY_AUTH_TOKEN`: source-map upload in local store builds.
- For a local Worker only: `BETTER_AUTH_SECRET` (`openssl rand -base64 32`, separate from production), `BETTER_AUTH_URL=http://localhost:8787`.

Expo loads `.env` automatically but inlines only `EXPO_PUBLIC_` variables into the app, so never give a credential that prefix. Production Worker secrets live in Cloudflare (`wrangler secret put`): changing `.env` does not update them.

## Publishing to Google Play

The EAS CLI is not installed in the project (`expo doctor` refuses that): run it at the version the store script pins, `vp dlx eas-cli@27.9.0`. Once per machine, sign in to the Expo account that owns the project: it keeps the upload key and the current `versionCode` (`"appVersionSource": "remote"` in `eas.json`).

```bash
vp dlx eas-cli@27.9.0 login
```

### 1. Build the `.aab`

From a clean `main`, after `vp run verify`. If the release needs server changes, deploy the Worker first (`server/README.md`): store builds talk to production. The exception is a Worker that refuses what the installed app still does (Pro-only pulls refuse free phones' pulls): then the app first, once testers have it.

```bash
vp run android:store   # writes dist/reprepgo.aab
```

EAS Build (`eas.json`) builds the store app's `.aab` from a clean prebuild, signs it with the upload key it keeps on Expo's servers (`vp dlx eas-cli@27.9.0 credentials` to back it up) and raises `versionCode` itself. Raise `version` in `app.json` for a release people should tell apart: every workout is stamped with it.

The script (`package.json`) builds with `--local`: on this machine (Expo's free cloud queue can take half an hour), with the same key. Its working directory is `~/.cache/eas-build` rather than `/tmp`, which is RAM here and too small for Skia's native libraries. `.env` supplies `SENTRY_AUTH_TOKEN`; cloud builds read it from the EAS environment instead.

A build cancelled part way leaves its copy in `~/.cache/eas-build/build`, and the next one stops at once with `Workingdir is not empty`. Delete that folder and run the script again:

```bash
rm -rf ~/.cache/eas-build/build
vp run android:store
```

### 2. Release it in Play Console

1. **Internal testing → Create new release**, upload `dist/reprepgo.aab`, write release notes, then **Next → Save and publish**. Internal testing skips review: testers get it within minutes from the join link on the track's Testers tab.
2. Install it from Google Play on a real phone and run a workout.
3. When it holds up, **Promote release** on the internal track to **Open testing** (or **Production**). The bundle is the same; nothing is rebuilt.
4. **Publishing overview → Send changes for review.** Open testing and production are reviewed, which can take a few days. Managed publishing holds approved changes until you press **Publish**.

A tester enrolled in several tracks gets the build with the highest `versionCode`, so internal testers always run the newest build ahead of the public.
