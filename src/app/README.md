# app

The routes (Expo Router): each file is a page's address. A route reads its params, composes a screen from
the features and navigates; anything with logic lives in the feature (`CODING_STANDARDS.md`, "Layers").
Routes may not import `useEffect` or `useLayoutEffect` (`AGENTS.md`).

| File                     | Page                                                                                                                                           |
| ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| `_layout.tsx`            | the root: runs `bootstrap/startup`, mounts the shared snapshot, the waiting and error screens                                                  |
| `(tabs)/_layout.tsx`     | the tab bar                                                                                                                                    |
| `(tabs)/index.tsx`       | Home: your streak and the picked day's log                                                                                                     |
| `(tabs)/challenges.tsx`  | your runs, then the catalog                                                                                                                    |
| `(tabs)/leaderboard.tsx` | the League tab (`leaderboard/components/league-screen.tsx`), or the sign-in card while anonymous                                               |
| `(tabs)/me.tsx`          | Profile (`account/components/profile-screen.tsx`)                                                                                              |
| `challenge/[id].tsx`     | a challenge's page: join, today's session, its days                                                                                            |
| `create.tsx`             | New challenge: pick a shape, or `?from=ours` to copy one of ours                                                                               |
| `build.tsx`              | the builder: `?shape=&exercises=` makes one (a bad link goes back to `/create`), `?copy=` customises ours (unchanged joins ours), `?id=` edits |
| `workout/[id].tsx`       | the camera session for a run or a surprise                                                                                                     |
