# Test debt

Almost every test here is a unit test: one module, real SQLite or plain data, the rest faked. Two kinds
are missing.

## Integration tests, done properly

The server's `*.integration.test.ts` files (auth, sync, consents, account, merge, traces, leagues,
waitlist) call the Worker's handlers in Node, on Miniflare's local D1 and R2, fresh per file
(`server/src/__fixtures__/worker.ts`).
They are integration tests living in the unit run: slow (one to six seconds each), and the rate-limit
ones make up to 120 real requests. Beside the CPU-heavy clip tests they ran past Vitest's 5 s limit, so
for now they run as their own project after the unit tests (`vite.config.mts`).

To do: a real integration suite with its own command and CI job and its own time budget, running the
Worker itself in Miniflare (workerd, as deployed), with the rate-limit tests reworked so they don't need
60 to 120 requests each.

## End-to-end tests

Nothing drives the app itself. Every flow that crosses the phone and the server is checked by hand on a
device over adb: sign-in, sign-out and sign-in again, Share and the consent sheet, sync after offline use,
Remove from this phone, account deletion, trace upload.

To do: an e2e suite (Maestro or Detox) on an emulator against a local or staging Worker, starting with
those flows.
