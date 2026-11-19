# Build a challenge

A user makes their own challenge: from a shape (One exercise, Sets, Circuit, Ladder, Build up), by copying one of ours, or by editing one they made. Saving lands on the new challenge's page, joined.

## Sub-features

- `build-shape` creates a challenge from a shape and exercises (`Create challenge`).
- `build-copy` copies a suggested challenge (`From ours`, or `Customize` on its page) and joins it.
- `build-edit` edits a challenge you made (`Edit challenge` on its page, then `Save`).
- `build-limit` free users hit the limit on a second complex challenge and see Pro (Circuit and others carry a `PRO` tag).

## How to get to it (user POV)

- Challenges tab → `Create` chip → `New challenge`.
- `New challenge` → `From ours`.
- A suggested challenge's page → `Customize`.
- Your challenge's page → `Edit challenge` (top right).

## Driving it with phone.sh

Preconditions:

- Baseline from the README; `phone.sh db before` taken.

- **Open.** `phone.sh tap Challenges`, `phone.sh tap Create`. Title `New challenge` with the five shapes: `One exercise`, `Sets`, `Circuit`, `Ladder`, `Build up`.
- **Pick a shape.** `phone.sh tap "One exercise"`. The next screen asks `Which exercise?`; `phone.sh ui exercises` and tap one.
- **Build steps.** The builder screens (parts, rows, rests, days) differ per shape; `ui` each screen and tap through to the `Create challenge` button. Record the labels you met in this file.
- **Save.** `phone.sh tap "Create challenge"`. The challenge page opens, joined (`Hold to start`).
- **Proof.** `phone.sh db built`; `challenges` and `challenge_versions` each have one more row than `before`, and `runs` one more for it.
- **Edit.** On that page `phone.sh tap "Edit challenge"`, change one number, `phone.sh tap Save`. Back on the page the change shows; `challenge_versions` gained a row.
- **Tidy.** Archive it from its page (the archive icon button, read its label from the dump) and confirm.

## Gotchas

- Circuit needs at least two exercises (`Pick at least two`).
- Copying a suggested challenge unchanged joins the original rather than creating a copy.
- A second complex challenge on the free tier routes to the paywall, not to a saved challenge.
- The step-by-step builder labels are not mapped yet; the first run fills them in.
