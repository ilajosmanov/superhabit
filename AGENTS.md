- Read `CODING_STANDARDS.md` before adding, moving or testing code: it defines the layers, where files go and what a useful test is.
- Before implementing functionality or copying code, search the codebase for an existing implementation. Reuse or extend existing code instead of duplicating it.
- Use `vp` directly for tooling and package management; it handles the package manager. Prefer built-in commands such as `vp check`, `vp check --fix`, `vp lint`, and `vp fmt`. Do not add redundant package scripts for these defaults.
- Run `vp check` and `vp run typecheck` before finishing changes; run relevant tests when behavior changes.
- Configure Oxlint, Oxfmt, and Vitest in `vite.config.mts`. Expo / Metro handles app serving and builds.
- Pin development tooling versions. When upgrading Vite+, align the Vite alias and Vitest version in `pnpm-workspace.yaml` with `vp toolchain`.
- Put plain TypeScript tests beside their source as `src/**/*.test.ts`; import test APIs from `vite-plus/test`. Native component tests need a separate setup.
- Worktrees live in `.claude/worktrees/<name>` (git-ignored): `git worktree add .claude/worktrees/<name> -b <branch>`, never beside the repo. Then `vp install` and copy in `expo-env.d.ts` (typecheck needs it) from the main checkout.
- Recorded pose traces (`src/exercises/__fixtures__/traces/`) are git-ignored, and the clip tests skip silently without them. Right after creating a worktree (Claude or Codex), copy them in from the main checkout: `cp -r --reflink=auto /home/io/Work/superhabit/src/exercises/__fixtures__/traces <worktree>/src/exercises/__fixtures__/` (btrfs, so the copy is free).

## Comments and READMEs

- No comments. Names, types and tests say what code does; a reason for a choice goes in the commit message, not the code. A comment is never a reason to skip work: do it, or ask.
- The one exception is a deliberate limit: `// shortcut: <the limit>, <when to upgrade>` (CODING_STANDARDS.md, "Shortcuts"). Tool directives (`@ts-expect-error`, `oxlint-disable`, `/// <reference>`) are not comments.
- Lint enforces this for TS/JS (`reprepgo/no-comments`, `scripts/no-comments.mjs`); hold Kotlin, Swift, Gradle and config files to the same rule by hand.
- No new README files. Keep `README.md` (setup, running, releasing) and `server/README.md` (overview, dev, deploy) current in the same change. `src/exercises/README.md` is the owner's own notes: never edit it unless asked.

## Fixing and building

- Fix the cause, not the symptom: find whether our code, a library or a missing test is at fault, and fix it there.
- Patch only when no other option exists, and discuss it with the owner first. A patch is a `pnpm patch` of a dependency, or a catch, retry or fallback that hides a failure.
- Refactors, fixes and features are systematic: name the problem, then find the established pattern for it (https://refactoring.guru/ catalogues design patterns, refactorings and code smells) instead of a one-off solution.

## React rules

Each kind of state has one owner. Lint enforces most of this; do not disable it.

- Lifecycles (native resources, timers, speech, sessions): XState v5 actors (`fromCallback` with a cleanup function, `fromPromise`) invoked by a machine. Screens in `src/app/` may not import `useEffect` or `useLayoutEffect`.
- Per-frame data (pose points, angles): Reanimated shared values drawn with Skia. It never goes into React state.
- Native results are pushed (`scheduleOnRN` from the frame worklet), never polled with timers.
- React Compiler memoizes everything: never write `useMemo`, `useCallback` or `memo`. Dev builds fail when it can't compile a component (`panicThreshold` in `babel.config.js`); fix the code, don't opt out with `'use no memo'`.
- Views one screen repeats many times (grid cells, bars, list cards) use `View` with `StyleSheet` styles and `useColors()` colors instead of `className`: NativeWind runs a styling hook per element, and dropping it made those parts render 25–40% faster on a mid-range phone. Text and one-off views keep `className`.

## Expo rules

- Expo ships breaking changes every SDK release, so remembered APIs are often renamed, moved or removed. Before writing code that touches an Expo, EAS or React Native API, check the installed Expo major in `package.json` and read its docs at `https://docs.expo.dev/versions/v<major>.0.0/`. Use `https://docs.expo.dev/llms.txt` for guides.
- Configure native behavior through `app.json` and config plugins. Never hand-edit generated `android/` or `ios/` directories.
- Rebuild the development app after changing native dependencies or configuration.

Prefer the installed packages' docs and source over remembered APIs: this stack moves faster than training data.
