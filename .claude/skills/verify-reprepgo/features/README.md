# RepRepGo verification map

The maintained list of what a user can do in RepRepGo and how to prove each on the phone. Read this index, then the matching feature file.

## Baseline preconditions

- `phone.sh doctor` shows the dev app installed, Metro running, the 8081 reverse in place, and the server you expect (staging unless Metro's env says otherwise).
- `phone.sh open` then `phone.sh ui ready` lists the four tabs: `Home`, `Challenges`, `League`, `Profile`.
- The data is the owner's own dev data. Nothing here starts from an empty app; note what exists before you change it (`phone.sh db before`).

## Driving conventions

- Move between screens by deep link (`phone.sh open <path>`) or by tapping visible text; never with Back presses.
- Run `phone.sh ui <name>` before each tap and tap by the text it printed, not by coordinates.
- Labels below are copied from the source; when a dump disagrees, the dump wins and this map gets fixed.
- After a change you made, undo it through the UI (Leave, Archive).

## Proof and skip reporting

- Each step: `ui` + `shot` after the action; data changes add a `db` copy and the row that changed.
- Name the feature ID and entry point with each artifact.
- A step the agent cannot perform (camera reps, Google picker, purchases) is reported unverified with its reason.

## Feature entry contract

Each file: an H1, one paragraph, then `Sub-features`, `How to get to it (user POV)`, `Driving it with phone.sh` (starting with `Preconditions:`), `Gotchas`.

## Features

- [Tabs and Home](./home.md) covers the four tabs, today's plan, the streak grid and the day log.
- [Join a challenge](./join-challenge.md) covers opening a challenge from the catalog or a link, joining, and leaving.
- [Build a challenge](./build-challenge.md) covers New challenge from a shape, copying one of ours, and editing your own.
- [Start a workout](./workout-start.md) covers Hold to start, the camera permission and the session screen up to the first rep.
- [Profile and Pro](./profile.md) covers sign-in, Train the coach, theme, deletion code, Sign out and the Pro paywall.
