---
name: check-account-writes
description: Model-check (TLA+, TLC) that the RepRepGo phone app never sends one account's data under another account's session while sign-in, sign-out, Replace, Delete my data, anonymous sign-in, crashes and sync rounds interleave. Use when a change touches sync.ts, keep-synced, sign-in/sign-out/session, adopt, account store, consent grant/withdraw, shareTraces, video backup (video-backup.ts, cloud-video.ts), startOver, the startup machine's forget/replace, or the oneAtATime turns.
---

# Check: no cross-account writes

**Property.** Every request that writes to the server (`/sync` POST, `/consent` PUT, `/traces` PUT, `/videos` DELETE) or pulls rows into the phone (`keepPage`, `/me` in `hearVideosDeleteOn`, the local forget after `/videos` DELETE, the arena runs kept after `/arenas` and `/arenas/:id`) carries the session cookie of the account whose data it is, or of the account that data was merged into (anonymous → Google), or no session at all.

**Harm if broken.** One person's workouts, challenges or trace-sharing consent land in another person's server account, or one person's "Delete backed-up videos" deletes another person's cloud videos (two Google accounts on one phone, or a signed-out account whose session expired while someone else signs in).

## Run

```
.claude/skills/check-account-writes/check.sh
```

Needs Java 17+. The script fetches the pinned `tla2tools.jar` v1.7.4, checks its SHA-256 digest,
and runs two configurations, including in CI:

| Config            | Expected result                                                       |
| ----------------- | --------------------------------------------------------------------- |
| `HistoricalGrant` | Fails `NoCrossAccountWrite` at the old trace opt-in (`by = "grant"`). |
| `AccountWrites`   | Completes with no invariant violation.                                |

The command exits 0 only if both results match. Run `check.sh AccountWrites` to check only the current model.
The current configuration treats accounts of the same kind as interchangeable for the safety check.

Read a violation with the pstack `/statechart` skill (it turns the TLC trace into the shortest path in plain words and draws the state chart when it passes). `check.sh` also prints each step with only the variables that changed.

## Counterexamples

### `grant`

`grant()` in `645c0f2` checked for sign-out before `await settle()`. While it waited, the server could end A's session and Google sign-in could leave B's cookie behind the "Sign in as B?" dialog. The opt-in then sent A's answer under B's cookie. `sendConsent` now requires the kept owner and a usable cookie inside `cookieTurn`, which keeps sign-in from changing the cookie during the request. `GrantTell`, `WithdrawStart`, and `WithdrawNext` (including the round variants) use that boundary. The phone regression test in `src/account/consent.test.ts` stops the file move and lets the account session change before it resumes.

### `keepArenaRuns` (fixed 2026-11-25)

Found by this model when the arena reads joined it: A's session ends, someone signs in as B and reaches "Sign in as B?" (the cookie is now B's), and the app is killed. Reopened, A is still kept and signed out with B's cookie; tapping A's arena row on Home opened the arena page, whose `/arenas/:id` went out with B's cookie and wrote B's answer (or a 404 close) into A's runs. `ask` in `src/arenas/server.ts` now refuses while the kept account is signed out; the `~signedOut` guard on `ArenaRead` models exactly that.

### `deleteCloudVideos` (fixed 2026-11-22)

Found by this model before the video backup shipped: a "Delete backed-up videos" queued behind a Google sign-in as B went out with B's cookie. `deleteCloudVideos()` now takes `owner()` when asked and, inside `syncTurn`, sends nothing unless `account()` is still that id and not signed out, and forgets the local list only if the account is still that id. The `DeleteSend` and `DeleteForget` guards model exactly that.

### `withdraw next` (fixed 2026-11-22)

Found by this model when the `ads` consent joined `traces`: `withdraw()` checked `account()?.signedOut` once, before its loop over kinds. With the traces "no" in flight, a 401 plus a Google sign-in as B (account still A while "Sign in as B?" is open) sent the ads "no" with B's cookie and dropped A's queued withdrawal. Each withdrawal now goes through `sendConsent` with the original owner, as in `WithdrawNext` and `RoundWithdrawNext`.

## Does my change touch this?

Covered code, last confirmed against commit `aab07fe` (2026-11-19). `git diff aab07fe -- <files>` on any of these means the model needs another look:

| Model action(s)                                                     | Code                                                                                                                                                                       |
| ------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `RoundStart` … `RoundDone`                                          | `syncRound`, `sendAll`, `pullAll`, `keepPage` in `src/account/sync.ts`; started by `round` in `src/bootstrap/keep-synced.ts`                                               |
| `RoundWithdraw` … `WithdrawNext`                                    | `tellWithdrawal` / `withdraw`, `decline` in `src/account/consent.ts`; `declineAds` in `src/account/ads.ts`                                                                 |
| `GrantStart` … `GrantTell`                                          | `grant` in `src/account/consent.ts`, `grantAds` in `src/account/ads.ts`, `becomeAnonymous` in `src/account/anonymous.ts`, `keepSignIn` in `src/account/store.ts`           |
| `ShareStart`, `ShareFile`, `ShareUpload`                            | `shareTraces` in `src/account/share-traces.ts`                                                                                                                             |
| `SignInStart` … `SignInKeep`                                        | `signInWithGoogle`, `mergeable` in `src/account/sign-in.ts`; `replacing`, `keepSignIn` in `src/account/store.ts`                                                           |
| `Replace`, `ReplaceClear`, `ReplaceAdopt`, `KeepTheirs`             | the dialog in `src/account/components/sign-in-card.tsx`; `replaceAccount` in `src/account/store.ts`; `forgetting` actor / `endSession`                                     |
| `AskStart`, `AskGot`                                                | `checkSession`, `askSession` in `src/account/session.ts`                                                                                                                   |
| `SignOutStart`, `SignOutMark`                                       | `signOut`, `endSession` in `src/account/session.ts`, `markSignedOut` in `src/account/store.ts`                                                                             |
| `SessionEnds`                                                       | `call` / `sessionEnded` in `src/account/call.ts` (a 401 marks the account signed out)                                                                                      |
| `ForgetStart`, `ForgetClear`                                        | `forget` in `src/bootstrap/startup.ts`, `forgetAccount` in `src/account/store.ts`                                                                                          |
| `StartOver`                                                         | `startOver` in `src/bootstrap/start-over.ts`                                                                                                                               |
| `Ready`                                                             | `ready` / `forgetting` / `replacing` states in `src/bootstrap/startup.ts` (keep-synced and the UI only exist in `ready`)                                                   |
| `syncT`, `cookieT`, `folderT`, `consentT`                           | `syncTurn` (sync.ts), `cookieTurn` (auth-client.ts), `inAccountFolder` (`src/storage/account.ts`), `inTurn` (consent.ts), all `oneAtATime` from `src/lib/one-at-a-time.ts` |
| `adopt` inside `GrantAdopt`, `SignInKeep`, `ReplaceAdopt`, `AskGot` | `adopt` in `src/account/adopt.ts`                                                                                                                                          |
| `HearStart`, `HearAsk`, `HearKeep`                                  | `hearVideosDeleteOn` in `src/account/video-backup.ts` (`/me` in `syncTurn`, then `forgetCloudVideos` / `keepVideosDeleteOn`); called by `round` in keep-synced.ts          |
| `DeleteAsk`, `DeleteSend`, `DeleteForget`                           | `deleteCloudVideos` and the `backups` machine in `src/account/video-backup.ts`, its dialog in `src/account/components/video-backup-card.tsx`                               |
| `ArenaRead`                                                         | `readOverview`, `readDetail` (`ask`, then `keepArenaRuns` / `leaveArena`) in `src/arenas/server.ts`; called by `round` in keep-synced.ts and by the arena screens          |

Arena rows confirmed against the uncommitted `arenas` change (2026-11-26): `ask` and every arena write (runs and the saved answers) also refuse while the cookie is crossed, from `crossCookie()` just before the Google `signIn.social` until `keepSignIn` adopted the account or the "Sign in as B?" dialog's Keep ended that session (`uncrossCookie`); `ArenaRead`'s `signIn \notin {"social", "keep", "asking", "clear", "adopt"}` is that refusal. Earlier (2026-11-25): the reads take no turn, and `ArenaRead`'s `~signedOut` is `ask`'s signed-out refusal. The request and the keep are one action although a network await sits between them: the keep writes only while `sessionNow()` (the account, and the sign-in count) is what it was at the request, and `merged` only grows, so a read whose cookie is not crossed when it goes out cannot become crossed by its keep. That one step is exact because `sameAccount` checks the session and `signedOut` inside the same synchronous block as each local write (`keepArenaRuns`, the 404 and Leave `leaveArena`), with no `await` between the check and the write. Two actions with the owner and cookie kept in variables said the same but grew the state graph past 200 million states. Video rows confirmed against the uncommitted `video-backup` change (2026-11-22); the `ads` consent rows (`grantAds`, `declineAds`, the per-kind withdrawal loop) against the `meta-ads` change (2026-11-22). RevenueCat's `$fbAnonId` (`setFBAnonymousID` in `src/account/purchases.ts`) was read, not modelled: both calls run inside `identityTurn` in the same tick as their account check.

Read on purpose and not modelled:

- `backUpVideo` (upload link POST, `File.upload`, confirm PUT, `keepCloudVideo`). The server binds the take to the session's user: `uploadLink` signs only if `sets` has the set under that user (else 409, and the phone returns `false`), the signed key is `videos/<that user>/<set>-<take>` (`keyOf` in `server/src/videos/store.ts`), the presigned PUT carries no cookie, and `keepVideo` HEADs `keyOf(<cookie's user>)`, so a link or confirm under another account finds no set or no object. Set ids reach another account's server rows only through a crossed `/sync`, which `RoundSend` already checks. Its turns write nothing shared, so leaving them out only adds interleavings.
- The local `video_backup` outbox change from the switch or `deleteCloudVideos` is sent by `sendAll` (`RoundSend`); pulled `video` / `video_backup` rows go through `keepPage` (`RoundKeep`).
- `cloud-video.ts` playback and `shareableCopy` (GET `/videos/...` with `cookieNow()`): reads; the server answers only for the cookie's user's own `videos` rows.

A new code path that writes to the server, changes the cookie, or changes the account also needs a new action, even if it lives in a file not listed.

## How the model maps the code

- One action is the synchronous JavaScript between two awaits that wait on real I/O (network, files, native). Code that only awaits already-settled promises stays in one action: `AskGot` holds both `askSession`'s result and `checkSession`'s `keepAccount`; `GrantAnon`/`GrantAdopt` include `grant`'s signed-out check.
- Turns are mutexes: an action that needs one waits until it is `Free`. Holding a turn across an await is modelled; a request issued and answered inside one turn may be collapsed into one action when the code after the answer only touches the phone.
- A write is recorded with the cookie at the moment of the request and the account whose rows are read at that moment. `Crossed` allows the local account (its data always goes to whoever signs in), cookies of `none` (401), and an anonymous account merged into a Google one by `signIn.social`.
- `Crash` drops everything in memory at any point; the account, cookie, merges and server stay.
- Turns are not FIFO in the model, but `oneAtATime` is: a job queued first runs first. Actions that tap, queue and take the turn in one step (`RoundStart`, `SignInStart`, `AskStart`) may not take `syncT` while a job queued earlier waits for it (`SyncQueued`: `hear = "ask"`, `del = "send"`). Without it TLC reports a sign-in that overtakes a queued `hearVideosDeleteOn`, which the code cannot do: hear queues only while signed in, and a Google sign-in can only be tapped while signed out.
- Modal dialogs: the "Delete backed-up videos" dialog stays open until the job ends, so `SignInStart` and `ForgetStart` (both start from a tap) need `del = "idle"`, and `DeleteAsk` needs `signIn # "asking"`.
- Over-approximations (fine for safety): rounds and uploads may send any number of batches; `SessionEnds` can fire whenever an account is signed in; every round may pull (`isPaid` not modelled).

**Bounds and what is left out.** Two Google users (`A`, `B`), two anonymous users (`X`, `Y`), every interleaving and crash point, unbounded steps (the state graph is finite and fully explored). Not modelled: the server's own correctness (that `/sync` writes under the cookie's user, that the anonymous merge moves everything), purchases/RevenueCat, iOS-specific code, and reads that write nothing (`hearAnswer`; `/me` except in `hearVideosDeleteOn`). `Crossed` checks accounts, not rows: a row the wrong account reads is out of scope.

## Real bug or modelling error?

Before reporting a violation, walk its steps in the code:

1. Each step must be reachable by a person: two dialogs that are both modal cannot be open together; a screen action needs the UI mounted (`Ready`).
2. Between two steps of the same process there must be a real await (network, file system, native) in the code. If the code runs both without real I/O between, merge them in the model; that is a modelling error, not a bug.
3. If both hold, it is a finding. Report it as a short story in the code's words (who taps what, which request goes out with whose cookie). Do not weaken `Crossed`, add guards the code does not have, or change product code unless the owner asks.

Three modelling errors were fixed this way while building it (2026-11-19): `checkSession`'s `keepAccount` split from `askSession`, Delete my data overlapping Replace (one startup state at a time), and Delete my data under the modal sign-in dialog.

## Changing the model after an intended code change

Edit `AccountWrites.tla` so the actions match the new code (same action names where the code keeps its function names), run `check.sh`, and confirm each changed guard can fail: remove it in a scratch copy and see TLC catch it. Then move the commit above to the new `HEAD` and update the table. Move it only after you have read the covered code at that commit and confirmed the model still describes it.
