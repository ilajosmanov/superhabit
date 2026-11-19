# Join a challenge

A user opens a challenge from the Challenges catalog or a link, sees its preview, joins it (a run starts today), and can leave it again. A joined challenge shows `Hold to start` instead of `Join`.

## Sub-features

- `challenge-open` opens a challenge page from the catalog or `reprepgo://challenge/<id>`.
- `challenge-join` joins (`Join`, or `Start again` for one run before) and creates a run.
- `challenge-leave` leaves a joined challenge after confirming.
- `challenge-customize` opens the builder with a suggested challenge copied (`Customize`), see [build-challenge](./build-challenge.md).

## How to get to it (user POV)

- Challenges tab → a card in the catalog.
- A Home row for a challenge you already joined.
- A link `reprepgo://challenge/<id>`.

## Driving it with phone.sh

Preconditions:

- Baseline from the README.
- `Squat burpee pyramid` (`c5f8246e-17f0-44f5-855a-9113d622b78c`) is not joined: its page shows `Join` or `Start again`, not `Hold to start`.

- **Open from the catalog.** `phone.sh tap Challenges`, `phone.sh ui catalog`, `phone.sh tap "Squat burpee pyramid"` (below the fold on a phone screen; use the link when `tap` exits 4). The page title is `Squat burpee pyramid` with a status line and the preview.
- **Open by link.** `phone.sh open challenge/c5f8246e-17f0-44f5-855a-9113d622b78c`. Same page.
- **Join.** `phone.sh db before`, then `phone.sh tap Join` (or `Start again`). The footer turns into `Hold to start` and a `Leave challenge` button.
- **Proof of the run.** `phone.sh db joined`; `select id, started_on, ended_on, end_reason from runs where challenge_id = 'c5f8246e-17f0-44f5-855a-9113d622b78c'` has one more row than `before`, `started_on` today, `ended_on` empty; `outbox` gains `run|join`. Home lists `Squat burpee pyramid, 38 sets today, day 1 of 28`.
- **Leave.** `phone.sh tap "Leave challenge"`, `phone.sh ui leave-dialog` shows `Leave this challenge?`, then `phone.sh tap Leave`. The app returns to Home (`Nothing planned` when it was the only run); the row gets `ended_on` today and `end_reason` `left`, `outbox` gains `run|leave`; the challenge page now offers `Start again`.

## Gotchas

- Joining twice fast is guarded; a second tap before the run is saved does nothing.
- On a rest day the footer reads `Rest day · no workout due` instead of `Hold to start`.
- An archived or newer-version challenge shows `ARCHIVED` or `UPDATE THE APP TO DO THIS CHALLENGE` and cannot be joined.
- Leaving keeps the days done; joining again starts from day 1.
