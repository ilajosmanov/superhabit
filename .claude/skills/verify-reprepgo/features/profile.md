# Profile and Pro

Profile holds the account: sign in with Google (to publish and join arenas and, on Pro, sync to other phones), the `Train the coach` sharing switch, the deletion code, theme, the privacy policy, Sign out, and the Pro card that opens the paywall.

## Sub-features

- `profile-signin` shows `Continue with Google` while local or signed out (also on the Arenas tab, New arena and an invite link).
- `profile-sharing` turns `Train the coach` on (asks `Train the coach?`) and off.
- `profile-theme` switches theme.
- `profile-code` shows `Your deletion code` and `Share code` (only for an anonymous account that has registered; hidden when signed in with Google or never registered).
- `profile-signout` asks `Sign out?`; signing out keeps everything on the phone and only stops syncing.
- `profile-resume` the same Google account signing in again resumes: no replace dialog, the queued changes go up.
- `profile-pro` opens the paywall from `See Pro` (`REPREPGO PRO`, `Restore`, `Terms`, `Privacy`); on Pro the card shows the plan and `Renews on <date>.` instead, `Switch to yearly` only on the monthly plan and `Manage in Google Play` only when the store gives a manage link.

## How to get to it (user POV)

- Profile tab.
- Arenas tab while signed out shows the same sign-in card; anonymous, it shows karma with the sign-in card in place of `Start an arena`.
- `reprepgo://pro` opens the paywall (`pro?from=builder` and `pro?from=freezes` open the other versions).

## Driving it with phone.sh

Preconditions:

- Baseline from the README; `phone.sh db before` taken.

- **Open.** `phone.sh tap Profile`, `phone.sh ui profile`. Title `Profile`; the dump shows the account state (sign-in card or signed-in name), the Pro card (`REPREPGO PRO` with `See Pro`, or on Pro the plan and `Renews on <date>.`) and `Train the coach`; `Theme` (`Light` / `Dark` / `System`) sits at the fold, `Privacy policy` below it.
- **Sign in.** Local or signed out only. `phone.sh db signin-before`, then `WAIT=3 phone.sh tap "Continue with Google"`. Android's picker opens (`Sign in to RepRepGo Dev?`, one row per Google account on the phone); pick the first account: `WAIT=6 phone.sh tap "Sign in"` (with several accounts, tap the first account row first). Profile then shows the name and `SIGNED IN WITH GOOGLE`; Arenas shows `Start an arena` and the nickname row instead of the sign-in card.
- **Proof of sign-in.** `phone.sh db signed-in`: `settings` key `account` holds the Google user id with `anonymous` false, and `outbox` is empty (everything queued while local was sent). On staging (read-only, env from the main checkout's `.env`): `cd server && CLOUDFLARE_ENV=staging vp exec wrangler d1 execute reprepgo-staging --remote --json --command "select id, is_anonymous from user where id='<id>'; select id, user_id, ended_on, end_reason from runs where user_id='<id>'"` shows the user and the phone's runs.
- **Sign out.** Signed in only; record staging's `select count(*) from session where user_id='<id>'` first. `phone.sh drag Theme -1000` (the button is below the fold), `phone.sh tap "Sign out"`; the dialog reads `Sign out?` / `Everything stays on this phone. Syncing stops until you sign in again.`; `WAIT=4 phone.sh tap "Sign out"`. Profile shows `Signed out. Everything stays on this phone; sign in to sync it again.` with `Continue with Google`, no `Sign out`, and the delete button reads `Remove from this phone`.
- **Proof of sign-out.** `phone.sh db signed-out`: `account` keeps the same id with `signedOut` true, every run and workout is still there. Staging's session count for the user drops by one.
- **Syncing stops.** While signed out, join a challenge (see [join-challenge](./join-challenge.md)), wait 8 s: `outbox` keeps `run|join`, staging's runs for the user do not change.
- **Resume.** Same account: scroll Profile back up (`phone.sh drag "Train the coach" 1200`), sign in as above. No `Sign in as …?` dialog; Profile shows `SIGNED IN WITH GOOGLE`; `account` has no `signedOut`; `outbox` is empty; staging has the run joined while signed out and one more session. Leave the challenge again to tidy.
- **Sharing.** The label and the switch both read `Train the coach`; `tap` hits the label first, so tap the switch by its bounds (the second node, `phone.sh at <x> <y>`). While off, turning on asks `Train the coach?` with `Count me in` / `Cancel`. While on, the switch turns off at once with no dialog, and a withdrawal deletes the account's uploaded traces on the server: never turn it off on a signed-in account without the owner's say. `phone.sh db sharing`: `select value from settings where key = 'consent'` reads `{"traces":true|false,"policyVersion":"…"}`; once synced, staging's `consents` holds it too. Set it back the way it was.
- **Theme.** `phone.sh tap Dark`; the note changes from `Follows your phone. Workouts and videos stay dark.` to `Workouts and videos stay dark.` and `phone.sh shot theme` shows the new colours. `phone.sh tap System` to set it back. The choice lives in expo-sqlite's kv-store, not `reprepgo.db`, so the screenshot is the proof.
- **Paywall.** `phone.sh tap "See Pro"` or `phone.sh open pro`. `phone.sh ui paywall` shows `REPREPGO PRO`, `More for the days you train`, the picture `Two phones showing the same week of push-ups, kept in step`, a caption (signed in: `Every set and challenge on any phone you sign in on. Free keeps them on this phone.`), `ALSO IN PRO` with `Every challenge you build` and `Streak freezes`, the plans (`Yearly, <price> a year, <per month>/mo · <N> days free|no trial`, `Monthly, <price> a month, …`), the button `Start <N> days free` or `Subscribe for <price> a year`, `Restore`, `Terms`, `Privacy`. Prices and the trial come from the store offering; an account that used its trial sees `no trial` and `Subscribe for …` (2026-11-21: $39.99 / $7.99). Close it without buying: `phone.sh drag "Drag handle"` (the `Close sheet` backdrop lies under the status bar, so tapping it does nothing).

## Gotchas

- The picker belongs to `com.android.credentialmanager`; `phone.sh` allows taps there and nowhere else outside the app. The account is the owner's real Google account, on staging.
- Without Pro nothing is pulled after sign-in (`sync_cursors` stays empty); with Pro the account's server data comes down too.
- Signing in again over another Google account's data opens `Sign in as <name>?` with `Keep them` / `Sign in`; `Sign in` removes their data from the phone. Only drive it with the owner's say.
- Purchases use RevenueCat's test store in the dev app; never complete one without the owner.
- `Privacy policy`, `Terms` and `Manage in Google Play` leave the app; screenshot them, then `phone.sh open` to come back.
- The sharing answer is per phone and also lives on the server (staging `consents`); check both when proving it.
- Profile keeps its scroll position across tab switches. A node scrolled under the header still appears in the dump with clipped bounds, and `tap` then hits the header: scroll back first and check the node's bounds are below y≈260.
- In the picker, `Sign in with Google` (a heading) comes before the `Sign in` button; `tap "Sign in"` matches the button exactly.
