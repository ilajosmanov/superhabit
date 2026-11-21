# Build a challenge

A user makes their own challenge: from a shape (One exercise, Sets, Circuit, Ladder, Build up), by copying one of ours, or by editing one they made. Saving lands on the new challenge's page, joined.

## Sub-features

- `build-shape` creates a challenge from a shape and exercises (`Create challenge`).
- `build-copy` copies a suggested challenge (`From ours`, or `Customize` on its page) and joins it (footer `Join`).
- `build-edit` edits a challenge you made (`Edit challenge` on its page, then `Save`).
- `build-archive` archives a challenge you made (`Archive challenge`).
- `build-limit` free users with two complex challenges (Circuit, Ladder, or several parts) are stopped from making a third.

## How to get to it (user POV)

- Challenges tab → `Create` chip → `New challenge`.
- `New challenge` → `From ours`.
- A suggested challenge's page → `Customize`.
- Your challenge's page → `Edit challenge` / `Archive challenge` (top right).

## Driving it with phone.sh

Preconditions:

- Baseline from the README; `phone.sh db before` taken.

- **Open.** `phone.sh open create` (or Challenges tab → `Create`). Title `New challenge` with the shape tiles (`One exercise: one set a day`, `Sets: 5 × 20 · rest between`, `Circuit: a → b → c, rounds`, Ladder, Build up) and `From ours`.
- **Pick a shape.** `phone.sh tap "One exercise"`. A sheet opens on the same screen: `Which exercise?` / `YOU SET ITS NUMBER NEXT` and the exercise tiles (`Push-ups`, `Squats`, …).
- **Builder.** `WAIT=2 phone.sh tap Push-ups`. One builder screen: the name `Push-ups` with `Edit name`, `THE DAY, SET BY SET`, `The day: 1 set, phone stays`, `21 DAYS`, `PART 1`, `1 set. Change`, `Add before push-ups`, `Push-ups, 20 reps. Edit`, `Add after push-ups`, `Part`, `DAYS`, `ENDS <date>`, and the footer `Create challenge`. Nothing has to be stepped through before saving.
- **Save.** `WAIT=3 phone.sh tap "Create challenge"`. The challenge page opens, joined: `DAY 1 OF 21 · DUE TODAY`, `Leave challenge`, `Hold to start`, and `Edit challenge` / `Archive challenge` top right.
- **Proof.** `phone.sh db built`; `challenges`, `challenge_versions` and `runs` each have one more row than `before`; `select c.id, c.visibility, v.number, v.name, v.days from challenges c join challenge_versions v on v.id = c.current_version_id order by v.created_at desc limit 1` shows `private`, `1`, `Push-ups`, `21`.
- **Edit.** `WAIT=2 phone.sh tap "Edit challenge"` (same builder, footer `Save`), `WAIT=2 phone.sh tap "Push-ups, 20 reps. Edit"`. The row page shows `Swap`, `OVER THE DAYS` with `Steady` / `Build up`, the number, `Split across the day`, `Last day: as many as you can`, `Done`. `phone.sh tap "Build up"` (`Day 1 starts at 20 and reaches 40 by day 21.`), `WAIT=2 phone.sh tap Done`, `WAIT=3 phone.sh tap Save`. `phone.sh db edited`: the challenge has version `2` whose plan carries `"last":40`.
- **Tidy.** Leave it first (archiving does not end the run): `phone.sh tap "Leave challenge"`, `WAIT=2 phone.sh tap Leave`. Then `phone.sh open challenge/<id>`, `phone.sh tap "Archive challenge"`: `Archive this challenge?` / `This can’t be undone. To do it again, you’ll need to create a new challenge.` / `Cancel` / `Archive`; `WAIT=2 phone.sh tap Archive` returns to the tabs and sets `challenges.retired_at`.

## Gotchas

- Circuit needs at least two exercises (`Pick at least two`).
- Copying a suggested challenge unchanged joins the original rather than creating a copy.
- Saving an edit with nothing changed writes no version. In edit mode a daily challenge hides the weekday rest switches; change the row or the days instead.
- The free limit is two complex challenges; only then do Circuit and Ladder carry a `PRO` tag. New challenge then shows `2 complex challenges is the free limit` with `See Pro` / `My challenges`, and a refused save in the builder opens the same dialog with `See Pro` / `Not now`. A Pro account never sees it.
- Signed in, outbox rows (`challenge` / `create`, `edit`, `archive`) are gone once synced; prove sync on staging.
