# Watch and share a set

Every set the camera films is kept on the phone for 30 days. From Home's day log (or a joined challenge's day cards) the user opens a full-screen viewer that plays the takes set by set, and can send a set to an Instagram Story or Reel (with a stats sticker) or to any app through Android's share sheet.

## Sub-features

- `watch-open` opens the viewer from a day-log row with a play icon, or `Play set <n>` on a joined challenge's day cards.
- `watch-play` plays the take: `SET <i> OF <n>`, the exercise, the count over the goal, a scrub bar; tap right/left for next/previous, swipe down or `Close` to leave.
- `share-sheet` the share button opens `SEND THIS SET` with `Instagram Story`, `Instagram Reel` and `More…`.

## How to get to it (user POV)

- Home → day log → a row with a play icon.
- A joined challenge's page → `Play set <n>`.

## Driving it with phone.sh

Preconditions:

- Baseline from the README; a set filmed on this phone in the last 30 days (today's log rows carry a play icon ``). There is no deep link to the viewer.

- **Find a row.** `phone.sh open`, `phone.sh drag "DAY STREAK" -1000`, `phone.sh ui home-log`. Rows read `<exercise>, <hh:mm> · day <d> of <n>, <amount> reps`.
- **Open.** `WAIT=2 phone.sh tap "<row description>"`. While the take plays, uiautomator cannot dump (`ui` and `tap` exit 5), so take `phone.sh shot viewer` twice a second apart to prove playback: `Close` (X) top left, the share icon top right, `SET 1 OF 1`, the exercise, the count.
- **Share sheet.** Tap the share icon by coordinates from the screenshot (`WAIT=2 phone.sh at 994 206` on a 1116 px wide screen). The sheet pauses the take, so the dump works: `SEND THIS SET`, `Instagram Story`, `Instagram Reel`, `More…`, each Instagram row with `NOT INSTALLED` when Instagram is missing (a Reel under 3 s says `UNDER 3 S`). `phone.sh shot share-sheet`.
- **Leave.** Don't tap a row: each one leaves the app. `phone.sh drag "Drag handle"`, then tap the X by coordinates (`phone.sh at 119 206`); Home's log is back.

## Gotchas

- Filming is skipped when the phone has under 1 GB free; a take whose file is gone shows no play icon, or `THIS VIDEO IS NO LONGER ON YOUR PHONE` when shared.
- Any tap in the viewer outside the buttons moves to the next set or closes it; tap only the two buttons.
- The sticker goes to Instagram for free and Pro alike; `More…` sends the take as filmed.
