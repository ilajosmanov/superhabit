---
name: check-account-writes
description: Model-check (TLA+, TLC) that the RepRepGo phone app never sends one account's data under another account's session while sign-in, sign-out, Replace, Delete my data, anonymous sign-in, crashes and sync rounds interleave. Use when a change touches sync.ts, keep-synced, sign-in/sign-out/session, adopt, account store, consent grant/withdraw, shareTraces, startOver, the startup machine's forget/replace, or the oneAtATime turns.
---

# Check: no cross-account writes

**Property.** Every request that writes to the server (`/sync` POST, `/consent` PUT, `/traces` PUT) or pulls rows into the phone (`keepPage`) carries the session cookie of the account whose data it is, or of the account that data was merged into (anonymous → Google), or no session at all.

**Harm if broken.** One person's workouts, challenges or trace-sharing consent land in another person's server account (two Google accounts on one phone, or a signed-out account whose session expired while someone else signs in).

## Run

```
.claude/skills/check-account-writes/check.sh
```

Needs Java 17+ (`mise` has it). The script fetches the pinned `tla2tools.jar` v1.7.4 into `~/.cache/tla/`, checks its sha256, and runs two configurations (~30 s together, 11 M states):

| Config          | Models                                                             | Expected today                                               |
| --------------- | ------------------------------------------------------------------ | ------------------------------------------------------------ |
| `AccountWrites` | the code as it is                                                  | **fails** with the known finding below (`by                  | -> "grant"`) |
| `GrantFixed`    | the same, with the finding's fix modelled (`GrantRechecks = TRUE`) | passes: `Model checking completed. No error has been found.` |

Exit 0 only when both pass, so today it exits 1. Any violation whose `by` is not `"grant"` in `AccountWrites`, or any violation at all in `GrantFixed`, is new. One config alone: `check.sh GrantFixed`.

Read a violation with the pstack `/statechart` skill (it turns the TLC trace into the shortest path in plain words and draws the state chart when it passes). `check.sh` also prints each step with only the variables that changed.

## Known finding (open, reported 2026-11-19)

`grant()` in `src/account/consent.ts` checks `account()?.signedOut` before `await settle()` and sends `tell(true)` after it. In that gap: the server ends A's session, then someone signs in with Google as B and reaches the "Sign in as B?" dialog (the cookie is now B's). `tell(true)` then sends A's "yes, share my traces" under B's session, so B's account records a consent B never gave. The gap only exists when the previous answer was No (`answerNow() === false`), and the sign-in has to finish within a file move, so it is very unlikely in practice. The fix the model was checked with: repeat the signed-out check (or compare the cookie's user to `owner`) right before `tell(true)`. Once the code is fixed, make the `GrantTell` guard unconditional, delete `GrantRechecks` and `GrantFixed.cfg`, and the default run must pass.

## Does my change touch this?

Covered code, last confirmed against commit `aab07fe` (2026-11-19). `git diff aab07fe -- <files>` on any of these means the model needs another look:

| Model action(s)                                                     | Code                                                                                                                                                                       |
| ------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `RoundStart` … `RoundDone`                                          | `syncRound`, `sendAll`, `pullAll`, `keepPage` in `src/account/sync.ts`; started by `round` in `src/bootstrap/keep-synced.ts`                                               |
| `RoundWithdraw`, `Withdraw`                                         | `tellWithdrawal` / `withdraw`, `decline` in `src/account/consent.ts`                                                                                                       |
| `GrantStart` … `GrantTell`                                          | `grant` in `src/account/consent.ts`, `becomeAnonymous` in `src/account/anonymous.ts`, `keepSignIn` in `src/account/store.ts`                                               |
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

A new code path that writes to the server, changes the cookie, or changes the account also needs a new action, even if it lives in a file not listed.

## How the model maps the code

- One action is the synchronous JavaScript between two awaits that wait on real I/O (network, files, native). Code that only awaits already-settled promises stays in one action: `AskGot` holds both `askSession`'s result and `checkSession`'s `keepAccount`; `GrantAnon`/`GrantAdopt` include `grant`'s signed-out check.
- Turns are mutexes: an action that needs one waits until it is `Free`. Holding a turn across an await is modelled; a request issued and answered inside one turn may be collapsed into one action when the code after the answer only touches the phone.
- A write is recorded with the cookie at the moment of the request and the account whose rows are read at that moment. `Crossed` allows the local account (its data always goes to whoever signs in), cookies of `none` (401), and an anonymous account merged into a Google one by `signIn.social`.
- `Crash` drops everything in memory at any point; the account, cookie, merges and server stay.
- Over-approximations (fine for safety): rounds and uploads may send any number of batches; `SessionEnds` can fire whenever an account is signed in; every round may pull (`isPaid` not modelled).

**Bounds and what is left out.** Two Google users (`A`, `B`), two anonymous users (`X`, `Y`), every interleaving and crash point, unbounded steps (the state graph is finite and fully explored). Not modelled: the server's own correctness (that `/sync` writes under the cookie's user, that the anonymous merge moves everything), purchases/RevenueCat, iOS-specific code, and reads that write nothing (`hearAnswer`, `/me`). `Crossed` checks accounts, not rows: a row the wrong account reads is out of scope.

## Real bug or modelling error?

Before reporting a violation, walk its steps in the code:

1. Each step must be reachable by a person: two dialogs that are both modal cannot be open together; a screen action needs the UI mounted (`Ready`).
2. Between two steps of the same process there must be a real await (network, file system, native) in the code. If the code runs both without real I/O between, merge them in the model; that is a modelling error, not a bug.
3. If both hold, it is a finding. Report it as a short story in the code's words (who taps what, which request goes out with whose cookie). Do not weaken `Crossed`, add guards the code does not have, or change product code unless the owner asks.

Three modelling errors were fixed this way while building it (2026-11-19): `checkSession`'s `keepAccount` split from `askSession`, Delete my data overlapping Replace (one startup state at a time), and Delete my data under the modal sign-in dialog.

## Changing the model after an intended code change

Edit `AccountWrites.tla` so the actions match the new code (same action names where the code keeps its function names), run `check.sh`, and confirm each changed guard can fail: remove it in a scratch copy and see TLC catch it. Then move the commit above to the new `HEAD` and update the table. Move it only after you have read the covered code at that commit and confirmed the model still describes it.
