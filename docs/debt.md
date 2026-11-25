# Debt

## Tests

Almost every test here is a unit test: one module, real SQLite or plain data, the rest faked. Two kinds
are missing.

### Integration tests, done properly

The server's `*.integration.test.ts` files (auth, sync, consents, account, merge, traces, leagues,
waitlist) call the Worker's handlers in Node, on Miniflare's local D1 and R2, fresh per file
(`server/src/__fixtures__/worker.ts`).
They are integration tests living in the unit run: slow (one to six seconds each), and the rate-limit
ones make up to 120 real requests. Beside the CPU-heavy clip tests they ran past Vitest's 5 s limit, so
for now they run as their own project after the unit tests (`vite.config.mts`).

To do: a real integration suite with its own command and CI job and its own time budget, running the
Worker itself in Miniflare (workerd, as deployed), with the rate-limit tests reworked so they don't need
60 to 120 requests each.

### End-to-end tests

Nothing drives the app itself. Every flow that crosses the phone and the server is checked by hand on a
device over adb: sign-in, sign-out and sign-in again, Share and the consent sheet, sync after offline use,
Remove from this phone, account deletion, trace upload.

To do: an e2e suite (Maestro or Detox) on an emulator against a local or staging Worker, starting with
those flows.

## Counting

- **Plank hip height when the body is turned and the phone leans back.** `measurePlank` measures hip
  height above the wrists along gravity. When the phone leans back, gravity has a component along the
  camera's depth axis, so MediaPipe's depth guess leaks into that height. A Fairphone push-up set turned
  45° with the phone leaning about 21° (set 70a9cc1c, 2026-11-23) read the feet 0.25 m below the hands,
  with both on the floor. Hips read 0.61–0.85 forearm lengths against the 0.85 minimum, and 6 of 14 reps
  got "Get into a plank". Once the phone stood upright, all reps counted (hips at 1.4–1.6). To do: add
  that set to the device clips, labelled from its video, then measure hip height above the
  hands-to-feet line instead. Both supports are on the floor, so the depth error cancels. Re-run every
  push-up and plank clip (`TURN_MAX`'s shortcut in `positions/plank.ts` asks for this clip).

## Server limits the phone meets badly

- **Daily sync budget.** Past 10 MB in a UTC day, `POST /sync` answers 429 and the phone backs off and
  retries every 5 minutes until midnight, uploading up to 1 MB each time (up to about 288 MB), and a Pro
  phone stops pulling too, since the pull waits for the send. To do: answer with `Retry-After` set to the
  next UTC midnight; the phone skips sending until then and still pulls.
- **Long holds.** A trace is capped at 8 MB, and a 60 s plank made 715 KB, so a hold past about 11 minutes
  is refused with 413 and its trace is never shared (the workout still syncs). To do: lower the frame
  rate a long hold records at, or raise the cap for holds.
