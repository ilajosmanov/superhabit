# Tabs and Home

Home shows what is due today across joined challenges, a streak grid of recent weeks (a trained day turns amber), and the log for the picked day. The bottom bar switches between Home, Challenges, League and Profile.

## Sub-features

- `tabs` switches between the four tabs.
- `home-plan` lists today's due challenges, or "all done" / "nothing planned".
- `home-streak` picks a past day in the streak grid and shows its log below.
- `home-surprise` opens the surprise sheet from the Home action button.

## How to get to it (user POV)

- Launch the app; Home is the first tab.
- Tap `Home`, `Challenges`, `League` or `Profile` in the bottom bar.

## Driving it with phone.sh

Preconditions:

- Baseline from the README.

- **Open Home.** Run `phone.sh open` then `phone.sh ui home`. The dump holds `REPREPGO` and either `Home` as the title, or the all-done / nothing-planned state.
- **Each tab.** Run `phone.sh tap Challenges`, `phone.sh ui tab-challenges`; repeat for `League` and `Profile`, then `Home`. Each dump shows that tab's title (`Challenges`, `League`, `Profile`). From the Challenges tab, go back with `phone.sh open` (see the `tap` first-match rule).
- **Pick a day.** Tap a past day square in the streak grid (find it in the dump; squares may only carry bounds, then tap the bounds shown and look at the screenshot first). The log heading below changes to that day's words; tapping today again returns to today.
- **Proof.** `phone.sh shot home` with the plan and grid visible; compare joined runs with `select id, challenge_id, started_on, ended_on from runs` in a `db` copy.

## Gotchas

- With no training yet Home shows the intro "Do any set, and that day's square turns amber…" instead of a streak.
- A run drops off Home once it is over; it stays in the database.
- The surprise button is `Do a random set` (a die icon, top right).
- With no joined challenge, Home reads `Nothing planned` with a `Find a challenge` link instead of the `Home` title.
