# Tabs and Home

Home shows what is due today across joined challenges, a streak grid of the last 13 weeks (a trained day turns amber), and the log for the picked day. The bottom bar switches between Home, Challenges, League and Profile.

## Sub-features

- `tabs` switches between the four tabs.
- `home-plan` lists today's due challenges, or `All done today` / `Rest day` with a TOMORROW strip, or `Nothing planned`.
- `home-streak` picks a past day in the streak grid and shows its log below.
- `home-surprise` opens the surprise sheet from the Home action button.

## How to get to it (user POV)

- Launch the app; Home is the first tab.
- Tap `Home`, `Challenges`, `League` or `Profile` in the bottom bar.

## Driving it with phone.sh

Preconditions:

- Baseline from the README.

- **Open Home.** Run `phone.sh open` then `phone.sh ui home`. The dump holds `REPREPGO`, `Do a random set`, and one of: the `Home` title with plan rows (`<name>, <task> today, day N of M`), `All done today` / `Rest day`, or `Nothing planned` with `Find a challenge`.
- **Each tab.** Run `phone.sh tap Challenges`, `phone.sh ui tab-challenges`; repeat for `League` and `Profile`. Each dump shows that tab's title (`Challenges`, `Profile`; League shows the small header `LEAGUE`). From the Challenges tab, go back with `phone.sh open` (see the `tap` first-match rule).
- **Pick a day.** The grid and the day log are below the fold: `phone.sh drag "DAY STREAK" -1000`. The grid is one node whose description ends with the picked day, e.g. `Last 13 weeks of your streak, a square per day, TODAY · SAT 21 NOV · DONE`; copy it from the dump and `phone.sh tap` it. A tap lands on the grid's centre, which picks the Thursday of week 7 (e.g. `…, THU 8 OCT`). The log heading below changes from `TODAY · …` to that day, and an empty past day reads `No sets on this day.`
- **Surprise.** `phone.sh tap "Do a random set"` clears the picked day and opens a sheet: `SURPRISE · ONE GO`, the exercise name, `Start <exercise>`. Close it with `phone.sh drag "Drag handle"` without starting; the heading is back to `TODAY · …`.
- **Proof.** `phone.sh shot home` with the plan and grid visible; compare joined runs with `select id, challenge_id, started_on, ended_on from runs` in a `db` copy (runs with `ended_on` set are not on Home).

## Gotchas

- The streak panel always shows, `0` / `DAY STREAK` / `Any set today starts your streak.` before any training. The intro "Do any set, and that day's square turns amber. Days in a row are your streak." shows under the `Home` title or in `All done today`, never with `Nothing planned`.
- An empty today shows one of three random nudges ("The couch is winning today. One set and it loses." and two more) instead of `No sets on this day.`
- Day headings are upper case and may end in ` · MISSED`, ` · REST DAY` or ` · FROZEN`.
- Home keeps its scroll position across tab switches; scroll back up (`phone.sh drag "TODAY · <day>" 1500`) before looking for the plan.
- A run drops off Home once it is over; it stays in the database.
