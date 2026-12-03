# Arenas

An arena is a copy of a challenge several people do together with karma staked. The Arenas tab shows your karma and tier, the days left in this month, your nickname, the arenas you are in, `PUBLIC ARENAS` anyone can join and your finished ones. Signed in with Google you pick a nickname, publish an arena (public, or private by link), join one from the public list or a link, leave or cancel it, and see its result once. Anonymous, the tab shows karma, the public list and the sign-in card in place of `Start an arena`; an arena link opens with members under funny aliases (`Dinosaur`, `Chicken`…) and the sign-in card in place of `Join`. Signed out, only the sign-in card. Every arena screen shows its last answer at once and refreshes behind it; offline it keeps that answer, says arenas need a connection, and offers no actions.

## Sub-features

- `arenas-tab` karma (`KARMA · <TIER>`, `<n> TO SILVER`), `<MONTH> · <n> DAYS LEFT`, the nickname row, `YOURS` (cards for running and waiting arenas; a waiting one reads `STARTS <DATE>` with `<n> DAYS TO GO`), `PUBLIC ARENAS` (rows `<START> · <n> DAYS|∞ · <joined> OF <size> IN`, stake on the right), `Finished arenas`.
- `arenas-welcome` shown once per phone before the tab: `Welcome to arenas`, two steps, `Start an arena` (signed in) and `Look around first`; it comes back only when the phone's `arena_welcome_seen` setting is deleted.
- `arenas-nickname` `Pick a nickname` opens the sheet (`Pick a nickname`, `Next`, `EVERYONE WILL SEE`, `Yes, that's me`); afterwards the tab shows `YOUR NICKNAME`, the name, a small line saying what it is for, and `Share your nickname`.
- `arenas-new` New arena: `Pick a challenge` opens a sheet with `YOURS` and `READY-MADE` (rest-day and daily-total challenges included); each row has the name, its length, up to 5 exercise icons and an info button that shows every exercise, `All challenges` goes back, `Stake this one` picks it. Then `<n> DAYS` with the `∞ Until one is left` switch, `STARTS` with `Today` / `Tomorrow` / `Later…` (Android: the Material date dialog, up to 60 days ahead), stake slider up to your free karma (100 at most), people, the `Private` switch, `Publish · put in <n>`. After publishing the arena page opens with the share sheet over it.
- `arenas-page` an arena's page: status line (∞ arenas: `DAY <n> · CHALLENGE DAY <c>`), pot, `JOINED` / `PEOPLE`, a rule saying public or private, `Invite people` (shares the link), the delete button (`Leave the arena` / `Cancel the arena`; a cancel before the start returns the stake at once).
- `arenas-join` an arena link or a public row: `PUBLIC ARENA` or `PRIVATE · BY LINK`, the facts (`STARTS` or `STARTED Day <n>`), the challenge, `WHO IS IN` (aliases for anonymous readers), `Join · stake <n>`; full offers `Check for a free seat`.
- `arenas-result` a finished arena's result, shown once (on the tab or the page), `Done`, `Start another like it`.
- `arenas-signin` anonymous or signed out: the sign-in card on the tab, New arena and the link page's footer, see [profile](./profile.md).

## How to get to it (user POV)

- Arenas tab; `reprepgo://arenas`.
- `reprepgo://arena/new`, `reprepgo://arena/<id>`, `reprepgo://arena/join/<code>`, `reprepgo://arena/history`.
- A row under `PUBLIC ARENAS` opens its link page.

## Driving it with phone.sh

Preconditions:

- Baseline from the README; signed in with Google and online. Joining needs a second account with a nickname (the Fairphone, `SERIAL=bb986447`).

- **Open.** `phone.sh open arenas`, `phone.sh ui arenas`. The dump holds `ARENAS`, `<MONTH> · <n> DAYS LEFT`, the karma number and either `Pick a nickname` or the nickname.
- **Nickname.** Only if the account has none and the owner agreed (it can't be changed): `phone.sh tap "Pick a nickname"`, type, `phone.sh tap Next`, `phone.sh tap "Yes, that's me"`. Proof: the row shows it; the staging `nicknames` row for the account.
- **Publish.** `phone.sh open arena/new`, `phone.sh tap "Pick a challenge"`, tap a row (try one with rest days), pick a start, leave `Private` off, then `Publish · put in <n>`. The share sheet opens over the arena page; dismiss it with Back. Proof: the staging `arenas` row with `public = 1`, `plan`, `days`, `daily_total`, `endless`.
- **Join.** On the second phone, the arena shows under `PUBLIC ARENAS`; tap it, then `Join · stake <n>`. Its page opens and the first phone's page lists both under `JOINED`.
- **Anonymous.** On a phone signed in anonymously, open `reprepgo://arena/join/<code>`: members show as aliases, the footer shows the sign-in card. Proof: `phone.sh ui` holds no nickname of the members.
- **Saved answer.** Open the tab, leave it, turn Wi-Fi off, open `reprepgo://arena/new`: the form shows at once with the connection message and `Publish` disabled.
- **Leave.** On the second phone, tap `Leave the arena`, then `Leave`. Before the start the stake comes back.
- **Days and judging.** Rules that need days to pass (outs, payouts, the month turn) run without a phone: `python3 arena-flows.py [scenario ...]` plays them against staging with throwaway accounts, moves arenas into the past with SQL and deletes what it made. `own_deadline` proves a member who missed yesterday is out once their own noon passed (run it 12:00–22:00 UTC). The phone then only has to show it: `OUT ON DAY <n>` under `PEOPLE`, `You missed day <n>` on their own page. To see it on the phone: a throwaway organizer from `arena-flows.py` publishes a 3-day arena whose day 1 is rest (`schedule: ["rest", "training", "training"]`), the phone joins by `arena/join/<code>`, the organizer trains, `rewind` 1 day, trains again, `rewind` 1 more. The phone's account needs a known zone (a workout on staging); give a fresh account one old workout row and delete it after. Being out turns the phone's arena run into a solo challenge on Home; Leave it after.
- **Proof.** `phone.sh shot arenas-tab`, `arenas-new`, `arenas-page`, `arenas-join`.

## Gotchas

- Publishing stakes karma and a free account owns one open arena at a time; cancel what you made (`Cancel the arena`) before you finish.
- A nickname is permanent; don't set one on the owner's account without asking.
- With no saved answer, loading reads `Finding your arenas` / `Opening the arena` / `Counting your karma`; an error shows its text with `Try again`.
- The tab is labelled `Arena`; `phone.sh tap Arena` hits it.
