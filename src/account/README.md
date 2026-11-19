# Account

Who the phone's data belongs to, signing in with Google (optional), and the session with our server
(`server/`).

| File                              | Holds                                                                                                                               |
| --------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `server.ts`                       | the server's address (by app variant, or `EXPO_PUBLIC_SERVER_URL`), our Google Web client ID, `SessionGone`                         |
| `call.ts`                         | `call`: every call to our server; `sessionEnded` (a 401); `whyCallFailed`, its words                                                |
| `auth-client.ts`                  | Better Auth's client (cookie in secure storage, anonymous plugin); `cookieTurn`                                                     |
| `adopt.ts`                        | `adopt(from, to)`: the phone's files and data become another account's; `finishAdopting`                                            |
| `anonymous.ts`                    | `becomeAnonymous`: Share before signing in makes (or takes) the anonymous user                                                      |
| `sign-in.ts`                      | `signIn`: the Google button's machine. Google's sheet, the server's session, the ask, adopt                                         |
| `session.ts`                      | `checkSession` at launch (renews; name and photo); `signOut`, from Profile; `endSession`                                            |
| `consent.ts`                      | `consent`: the sheet's question; `asksAfterSave`, `setSharing`, `shares` (in force)                                                 |
| `me.ts`                           | `me`: Profile's sharing switch (`sharingShown`), Sign out, Delete account, Delete my data and Remove from this phone                |
| `sync.ts`                         | `send` the outbox, `syncRound` (send, then on Pro pull), `restored` (whole pull flag beside the cursor), `syncTurn`                 |
| `share-traces.ts`                 | `shareTraces`: shared traces go up once their workout has synced                                                                    |
| `store.ts`                        | its tables: the kept account, `replacing`, marked signed out, cleared to `local`; the sharing answer; `isPaid`, `pro`, `keepPro`    |
| `purchases.ts`                    | the RevenueCat boundary: build key, SDK lifecycle, kept-account identity, offering, buy and restore actors                          |
| `paywall.ts`                      | `paywall`: loading, plan selection, purchase, restore, cancellation and retry                                                       |
| `account-live.tsx`                | `AccountProvider`: the kept account, sharing answer, `paid` and `pro` in memory, current as each write returns                      |
| `components/sign-in-card.tsx`     | the sign-in card at the top of Profile and in place of League's board: why, Google's dark button                                    |
| `components/consent-sheet.tsx`    | the question after the first saved workout that recorded a trace                                                                    |
| `components/sharing-facts.tsx`    | what you share, what stays, how to stop (`SHARING_FACTS`); the privacy policy link                                                  |
| `components/profile-screen.tsx`   | Profile (board 23): the card or your name and photo, the Pro card, the sharing switch, deletion code, Sign out and Delete or Remove |
| `components/pro-card.tsx`         | Profile's Pro card (34d): free, what Pro adds and See Pro; on Pro, the plan, when it renews or ends, Switch to yearly, Manage       |
| `components/paywall-screen.tsx`   | Pro's paywall (34a), the `/pro` sheet: title and perks by where it opened (or the monthly→yearly switch), the key, Restore, links   |
| `components/paywall-plans.tsx`    | the plan cards (placeholders until the store prices them) and what the picked one charges, when, and that it renews                 |
| `components/radio.tsx`            | the plan's radio: Material's (Compose), drawn only; `radio.ios.tsx`, iOS's check circle                                             |
| `components/profile-feedback.tsx` | Profile's Share feedback: its button and the shared feedback form                                                                   |

There is always a kept account (`storage/account.ts`). A first launch keeps the `local` placeholder
(`anonymous: true`), so the app opens straight to Home and works offline; nothing reaches the server and
the outbox keeps filling. Share (the consent sheet or Profile's switch) first makes an anonymous user on
the server (`becomeAnonymous`); Google sign-in, from Profile's or League's card, makes or links a Google
account. Each step runs `adopt(from, to)`: `documents/<from>/` (videos, traces) is renamed to, or merged
file by file into, `documents/<to>/` (`moveAccountFiles`), then one transaction keeps the new account and
resets the pull cursor (a challenge is yours unless it is ours, so challenges need nothing), so the next sync sends the queue under the new session and, on Pro, pulls what
the account holds from other phones. A row in `settings` marks an adopt under way: one the app was killed in
is run again at launch (`finishAdopting`). Adopt, trace writes, and clearing or deleting the phone take
turns in one queue (`inAccountFolder` in `storage/account.ts`): each waits for a write in flight, and a
write queued after resolves its folder once they are done. Each sign-in and
Share keeps the server's answer and adopts it in the cookie's turn (`cookieTurn`), and skips when the kept
account changed while it waited. If the app is killed after the server answered but before the adopt, the
cookie holds a session the phone doesn't know: the launch's session check, the next Share, or Delete my
data (which then deletes nothing) takes it over when the kept account is the placeholder or anonymous,
in `syncTurn`, then `cookieTurn`, then the folder's queue, the order every path takes them in. `keepSynced` notices the account change and syncs;
its round, trace uploads included, holds `syncTurn`, so a sign-in never merges mid-upload.

Google's sheet (Credential Manager, `react-native-nitro-google-signin`) gives an ID token for our Web
client; the server checks it and starts a year-long session. The anonymous user's cookie goes with the
token (the Expo plugin sends none with an ID token, so `signIn` adds it with the `expo-origin` the
server's origin check needs alongside a cookie), and the server merges the
anonymous user's rows into the Google account. Sign-in takes a sync turn (`syncTurn`), so no round runs
between the server's merge and the phone's adopt. Whatever the phone holds becomes the account's, except
another Google account's data (signed out, or its session ended): then the card asks first
(`replacing`). Sign in clears their data from the phone (their folder stays, for their next sign-in);
Keep them ends the new session. Calls give up after 20 s (the client's timeout); the read of your
consent, after 5 s. A trace upload has no timeout of ours: Android's own gives up after 60 s without progress.

`bootstrap/startup.ts` keeps the placeholder at `identifying` and runs `checkSession` once `ready` (for
`local` only when a cookie is kept; it only ever updates the account kept when it asked). Better Auth's
Expo plugin writes the cookie an answer sets before the call returns, and the server answers an expired
session with a cookie that removes it. So when startup leaves `ready` the check's request is aborted (the
actor's `signal`), and every call that writes the cookie waits its turn (`cookieTurn` in
`auth-client.ts`): an answer already being read when the check stopped writes first, and a new sign-in's
cookie is written over it.

The consent sheet asks once, after the first saved workout that recorded a trace, whether you share your
traces (the points the camera tracks, never video) to train the counter; a new policy version asks again.
It isn't shown offline: Not now is never asked again, so it waits for a workout saved online. Going offline
while it is open, Share says it needs the internet and the traces stay unasked.
Yes needs the server, which keeps the proof; Not now is kept on the phone at once, and a withdrawal is
queued even if this phone never shared: the account may hold a yes from another phone or from before this
phone was cleared. For `local` it waits, and goes to the account Share or sign-in brings. The server holds one answer
per account: after each round that pulls, or would on Pro, the phone keeps it (`hearAnswer`), unless a no of its own still waits to be
sent, so signing in again, or another phone, shows what is in force. Traces wait in `unasked/` until then, and the answer moves them to
`pending/` or `private/` (`settleUnasked`); a move that failed or was cut short finishes at launch, and a
later yes finishes a no's moves before it asks the server. Decisions run in the order you made them; a yes
the server took after a newer one was asked for queues its own withdrawal. While Share runs both buttons
wait; swiping the sheet away then is Not now, and the Share the server took is withdrawn. Profile's switch
changes it later; turning it on shows the same facts first, and Cancel turns nothing on. The switch shows
the answer from the shared snapshot (`account-live.tsx`), so a change behind the screen
(`hearAnswer`) shows too; only while its call runs does it show the new place the machine holds. The
switch is off meanwhile.

After each sync round, `shareTraces` sends the traces in `pending/` whose workout the server has (the
workout feature's `setIsSynced`, handed in by `bootstrap/keep-synced.ts`), one at a time, while sharing is still on, and moves each to `sent/`. One the server can't read moves to `unread/`.
Turning sharing off stops them; the server deletes what was shared when it hears the withdrawal.

Delete account (Profile; Delete my data while anonymous) asks the server to delete the account. The
`local` placeholder and Remove from this phone (signed out of Google) skip that call. Removing keeps
the server account and, on Pro, brings back synced data on the next sign-in. When you remove while
turning sharing off still waits for the server, the dialog warns that shared traces stay shared. In all three cases, startup ends
the session and clears the database and the account's folder (`forgetAccount`) back to the placeholder.
A retry whose answer is a 401 (the first try's answer was lost, and the session went with the account)
says you've been signed out
instead of "Couldn't reach". An anonymous user who shared sees their id as a deletion code, for the
server's `/delete` page. Profile and the consent sheet link to the privacy policy at the server's
`/privacy`.

Your account on the server (`sync.ts`) holds your challenges, runs, workouts and freezes. The phone sends
its outbox oldest first, 10 rows a call (the server takes up to 50), and one at a time after the server
answers that a call was over its 1 MB; a taken row leaves it, a refused one is parked with the reason and
the rest go on. Then, on Pro only, it pulls the rows written since its cursor, page by page: every phone
sends (the League scores synced sets, and shared traces follow their workouts), but getting the account
back on a phone is Pro's, and buying Pro kicks a round that pulls what this phone hasn't had. The server asks
RevenueCat too (`server/src/pro/pro.ts`) and answers 402 off Pro; that round then pulls nothing. Each page and its cursor are
kept in one transaction. A local change waiting to send takes precedence. On Pro, the server's copy wins for a
change it has already refused. Rows come in the order the server last wrote them (an edited challenge after its
runs), so foreign keys are off while a page is kept and hold once the pull is whole. The pull writes each
feature's tables itself: the rows are the server's copies of what the features wrote, with no rule left to
apply. A page for an account or cursor that changed while the request was in flight is dropped. A send
and a pull never run at once. Nothing is sent or pulled for the placeholder. `restored` checks the
`pulled` row beside the cursor. The last page writes it, and an adopt or clearing the database erases
it. A withdrawal of sharing made offline is sent by `consent.ts` itself (`tellWithdrawal`), in turn
with `setSharing`. `bootstrap/keep-synced.ts` decides when.

Sign out (Profile, Google accounts only) works offline too and keeps everything on this phone: the account
is marked signed out, syncing stops, and Profile shows the card to sign in again. The same account signing
in again sends what waited and, on Pro, pulls; another account asks first (`replacing`) and clears this one's data
(its files stay in its folder). Each time a dialog opens it starts afresh (`me` states `signingOut` and
`deleting`, each `asking` until you tap); while a call runs its buttons are off. The session ends with the
server and Google first (`endSession`, in the cookie's turn; the Expo plugin clears the stored cookie even
offline): marked signed out before a kill, a cookie left behind would sign you back in at launch.

Every call to our server goes through `call` (`call.ts`): a 401 throws `SessionGone` and marks the kept
account signed out, if it is still the session that called (`sessionNow`: the same account, and no
sign-in since). The trace upload answers a 401 the same way, with `sessionEnded`. A Google account then
keeps working on the phone, as after Sign out: Profile and League show the card's "Signed out", and the outbox
waits until you do. An anonymous user (deleted with its code on the web, or a year away) goes back to
`local` at the next sync round (`startOver` in `bootstrap/start-over.ts`, which has each feature queue its
whole history again: `queueAllLibrary`, `queueAllWorkouts`, `queueAllStreakEvents`) and the sharing answer
is dropped, so a later Share or sign-in sends everything. Traces already sent stay in `sent/`.
Delete my data for such a user just clears the phone.
Any other error status throws `Refused` with its status (sync reads 413, League 503). `whyCallFailed`
turns an error into `offline`, `failed` or `signedOut`, and `FAILURE_TEXT` says each.

Only `store.ts` writes or queries this feature's tables (the sharing answer, the outbox's withdrawal, the
kept account, cached Pro entitlement), with two exceptions: `adopt.ts` keeps the new account with its journal row and resets the
pull cursor in one transaction, and `sync.ts`'s pull writes every feature's tables itself, and reads the
outbox to send it. Other files read the kept account (`storage/account.ts`) and the sharing answer
(`storage/consent.ts`) through storage's readers.

`SERVER_URL` follows the app variant (`extra.production`, set by `app.config.ts`): the store app
(`APP_VARIANT=production`, eas.json's production profile) talks to https://reprepgo.app, the dev app
(app.reprepgo.dev, every local build) to https://staging.reprepgo.app. `EXPO_PUBLIC_SERVER_URL`, set when
Metro starts or the release is built (Expo inlines it into the bundle then), overrides both: point a dev
build at your own Worker (`http://localhost:8787`) or, for a local release build, at production:
`EXPO_PUBLIC_SERVER_URL=https://reprepgo.app vp run android:preprod`. A dev app switched between servers
keeps the other server's session and rows: clear its data first.

Pro is RevenueCat's `reprepgo_pro` entitlement. `store.ts` caches it in the `paid` settings row. One SDK update path
handles listener pushes, identity reads, purchases and restores: requests older than the last applied
update, stopped actors and stale accounts cannot overwrite it. A superseded purchase or restore still
answers from the current entitlement; only a changed session discards the operation. Identical values
do not write again.
Startup's data migration deletes the old boolean testing row and preserves real entitlements.
`isPaid()` means `pro() !== null`; promotional, retired and lifetime products grant access too. Identity
jobs try the cached offering for a plan label without waiting on it to grant access. A missing label or
period end never removes Pro; loading offerings alone never writes an entitlement.

Startup owns the listener and observes only the kept account ID. RevenueCat starts anonymously; every
real server ID goes through `logIn`, including Better Auth's anonymous users. Receipt transfer is limited
to a phone that already held Pro before the identity job and whose new customer info lacks the active
entitlement. Adoption and sign-out preserve that row with the kept account. Removing or replacing the
account clears it, so the next person cannot take the previous person's subscription. An offline transfer
leaves the row intact and is retried by the next identity job even when the SDK ID already matches. Listener writes for the new
customer start only after reconciliation succeeds. Returning to `local` logs out
only an identified SDK user and never syncs the receipt back.

The SDK decides whether the entitlement is active when it fetches, and it never pushes an expiry. So the
listener's actor also watches the kept `until`: a minute after it passes, it invalidates the SDK's cache
and fetches again, in the identity queue. Purchases and restores run their store request in that queue
too, so the check never overrules one in flight. A renewal moves `until` and waits for the new end; a
cancelled plan (or a failing payment, which clears `willRenew`) that ran out clears the row without a
restart. Play can report a renewal late, so for an hour after `until` an ended plan still marked
renewing keeps Pro, whichever source the answer comes from (`apply`); the actor asks every 10 minutes
in that hour and once after it. Offline, the fetch fails and Pro stays until the SDK's next foreground
refresh. An identity job that fails (offline launch) runs again on the next foreground or settings
write; until it succeeds the listener ignores pushes.

The production Android app uses the Play app's public Google SDK key (`goog_…`) from RevenueCat › API keys.
The dev app uses its Test Store key only with `__DEV__`; dev release builds, missing keys and iOS without
an Apple key leave purchases off.
The server asks RevenueCat itself, by the account's id, before it answers a pull (`server/src/pro/pro.ts`).

Pro is offered only where you reach for a Pro thing: the builder at the free limit (its banner, a locked
Circuit or Ladder tile, the limit dialog), Home's freezes row and Profile's card, each opening `/pro?from=`
`builder`, `freezes` or `profile`; never unprompted, never on a camera screen. The paywall lists only what
Pro does today and takes its plans and prices from the store (`paywall`'s `plans`); once you are on Pro it
closes onto where you came from, with a "You're on Pro" snackbar, and what you reached for is unlocked
because `paid` flipped. A monthly subscriber can open the yearly-only sheet from the Pro card via
Switch to yearly (`/pro?from=switch`). Google Play charges the full yearly price and carries over the
remaining time on the monthly plan. The snackbar says "You're on yearly" once the kept plan is yearly.
