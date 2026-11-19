# bootstrap

The app's start, above every feature and below the routes.

| File                            | Holds                                                                                                                                                                                                                                                                                                                                                             |
| ------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `startup.ts`                    | the machine the root layout runs: migrate, keep an account (the `local` placeholder on a first launch; finish an adopt or a move of unasked traces cut short), seed, offer back a workout left open, keep today, write freezes of days that are over and delete videos past 30 days, check the session; after a deletion, clear the phone back to the placeholder |
| `keep-synced.ts`                | `keepSynced`, the actor that sends, and on Pro pulls (at the start, when the app or the network comes back, when the kept account or Pro changes), sends after a change is queued, then shares traces; nothing for `local` or a signed-out Google account; an anonymous user the server no longer has goes back to `local` (`start-over.ts`); slower retries      |
| `start-over.ts`                 | `startOver`: an anonymous user the server no longer has goes back to `local`, each feature's whole history queued again                                                                                                                                                                                                                                           |
| `day.ts`                        | `dayClock`, the actor that tells the day at midnight, when the app returns, and within a minute of a time zone change                                                                                                                                                                                                                                             |
| `left-open.ts`                  | `useLeftOpen()`: the workout startup found open; a page linked at launch waits for its Save or Discard                                                                                                                                                                                                                                                            |
| `leave.ts`                      | `useLeave()`: Profile's Delete account, Delete my data and Remove from this phone, plus the sign-in card's account replacement, sent to the startup machine                                                                                                                                                                                                       |
| `components/crash-feedback.tsx` | the crash screen's Send feedback: its button, which thanks you once sent, and the shared feedback form                                                                                                                                                                                                                                                            |
| `crash-reports.ts`              | starts Sentry before anything else runs: crashes, errors and a tenth of navigations, nothing about the person                                                                                                                                                                                                                                                     |
| `appearance.ts`                 | wears the theme you chose (light, dark or the phone's) at load, before the first frame; `chooseTheme` for Profile                                                                                                                                                                                                                                                 |

The day clock remains owned by startup; the root layout shares it through `components/today.ts` so
feature providers and screens read the same day without importing bootstrap.

While ready, startup runs the RevenueCat listener and account identity actor (`account/purchases.ts`).
Sign out keeps the account and its data on the phone, so startup stays ready.

`startup.ts` only orders the steps; each lives with its owner: opening and migrating the database in
`storage/`, the kept account, adopting and the session in `account/`, seeding our challenges in `challenges/`, sending and pulling in `account/sync.ts`, finding and saving or discarding a workout left
open through `workout/store.ts` and the machine in `workout/recovery.ts`. The store also owns startup
file cleanup, which waits until a pull (Pro only) has brought back the sets a video belongs to. After checking the database, `reading` mounts the shared `LibraryProvider` once. It gates
its children until the library has first been read; its wrapper's `onLayout` then reports `dataReady` once the
screens under it are laid out. Startup can then enter `ready` (or offer recovery) and hide the splash. No event is sent
during render, and the provider stays mounted through recovery and normal navigation. A failed step
shows the error and Retry; the machine hides the native splash only once, including after recovery or retry.
