# Arenas

The Arenas tab says Arenas are coming: the title, one sentence, and a drawn scene of four people on the same squat challenge, three still in and one out. Nothing on it can be tapped.

## Sub-features

- `arenas-coming` the placeholder page, the same signed in, local or signed out.

## How to get to it (user POV)

- Arenas tab.
- `reprepgo://arenas`.

## Driving it with phone.sh

Preconditions:

- Baseline from the README.

- **Open.** `phone.sh open arenas`, `phone.sh ui arenas`. The dump holds `ARENAS`, `Arenas are coming`, `Take on a challenge together with friends. Miss a day and you're out.` and the scene as one image node whose description starts `Four people doing the same squat challenge`.
- **Proof.** `phone.sh shot arenas` in the dark theme and again in the light one.

## Gotchas

- The title `Arenas are coming` differs from the tab's `Arenas`, so `phone.sh tap Arenas` hits the tab.
