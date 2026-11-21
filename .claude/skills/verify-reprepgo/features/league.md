# League

Signed in with Google, the League tab shows this week's board: your league (Bronze, Silver, Gold), your place and points, the week strip, the standings, the `Show my name` switch, and how points count. Local or signed out, it shows the sign-in card instead.

## Sub-features

- `league-board` shows `<LEAGUE> LEAGUE`, your place, `THIS WEEK` with `ENDS IN …`, and the standings rows.
- `league-points` opens `How points count` (points per exercise and the streak bonus).
- `league-name` the `Show my name` switch (and the first-time `Show your name?` dialog).
- `league-week-result` shows last week's result once (`LEAGUE · LAST WEEK`, `See this week's board`).
- `league-signin` local or signed out: `League` with the sign-in card and `Continue with Google`, see [profile](./profile.md).

## How to get to it (user POV)

- League tab.
- `reprepgo://leaderboard`.

## Driving it with phone.sh

Preconditions:

- Baseline from the README; signed in with Google and online for the board (Pro not needed).

- **Open.** `phone.sh open leaderboard`, `phone.sh ui league`. The dump holds `LEAGUE`, the place (`2`), `Bronze: league 1 of 3`, `BRONZE LEAGUE`, `OF <n> · <p> POINTS`, a standing sentence, `THIS WEEK`, `ENDS IN <n> DAYS`, the day letters, and rows like `1. <name>, 37 points`, `2. You, 20 points`; further down `Show my name`. If `See this week's board` shows, screenshot it, then tap it; if `Show your name?` shows, keep the owner's choice.
- **Points.** `phone.sh tap "How points count"` (the help icon top right). The sheet shows `How points count`, `Every rep and second the camera counts, up to each set's goal; …`, `EXERCISE` / `POINTS A REP`, rows like `burpees: 5.3 points a rep`, and `Streak bonus`. Close it with `phone.sh drag "Drag handle"`.
- **Proof.** `phone.sh shot league-board` and `phone.sh shot league-points`.

## Gotchas

- `Show my name` writes to the server; don't toggle it unless you set it back.
- With nobody scored yet the board shows the rules (`ONE WEEK`, `YOUR BOARD`, `MOVING`); with 0 points the footer offers `Score your first points` (opens the surprise sheet).
- Loading reads `Finding your league`; an error shows its text with `Try again`.
- Signed in, the screen has no `League` title, so `phone.sh tap League` hits the tab.
