# app

The routes (Expo Router): each file is a page's address. A route reads its params, composes a screen from
the features and navigates; anything with logic lives in the feature (`CODING_STANDARDS.md`, "Layers").
Routes may not import `useEffect` or `useLayoutEffect` (`AGENTS.md`).

| File                                                                 | Page                                                                                                                                                                     |
| -------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `_layout.tsx`                                                        | the root: runs `bootstrap/startup`, mounts the shared snapshot, the waiting and error screens                                                                            |
| `(tabs)/_layout.tsx`                                                 | the tab bar                                                                                                                                                              |
| `(tabs)/index.tsx`                                                   | Home: your streak and the picked day's log                                                                                                                               |
| `(tabs)/challenges.tsx`                                              | your runs, then the catalog                                                                                                                                              |
| `(tabs)/leaderboard.tsx`                                             | the League tab (`leaderboard/components/league-screen.tsx`), or the sign-in card while anonymous or signed out                                                           |
| `(tabs)/me.tsx`                                                      | Profile (`account/components/profile-screen.tsx`)                                                                                                                        |
| `challenge/[id].tsx`                                                 | a challenge's page: join, today's session, its days                                                                                                                      |
| `pro.tsx`                                                            | Pro's paywall (`account/components/paywall-screen.tsx`), a native sheet over a see-through route: `?from=builder\|freezes\|profile\|switch`                              |
| `create.tsx`                                                         | New challenge: pick a shape, or `?from=ours` to copy one of ours                                                                                                         |
| `build/_layout.tsx`                                                  | the builder's stack and its one draft: `?shape=&exercises=` makes one (a bad link goes back to `/create`), `?copy=` customises ours (unchanged joins ours), `?id=` edits |
| `build/index.tsx`                                                    | the builder's page (25b)                                                                                                                                                 |
| `build/part.tsx`, `build/row.tsx`, `build/rest.tsx`, `build/add.tsx` | pushed over it: a part's rounds (25d), a row (25c), a rest, the + page (25e)                                                                                             |
| `workout/[id].tsx`                                                   | the camera session for a run or a surprise                                                                                                                               |
