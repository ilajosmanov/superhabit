---
name: check-consent-outbox
description: Model-check account ownership and retention of pending phone consent when editing consent, account adoption, replacement or sync.
---

Run `./.claude/skills/check-consent-outbox/check.sh` from the repository root. CI runs all three configurations.

- `HistoricalCrossAccount` replays [#40](https://github.com/ilajosmanov/superhabit/pull/40). A direct grant resumes after the cookie changes during the Replace dialog.
- `HistoricalLostOnLink` replays [#50](https://github.com/ilajosmanov/superhabit/issues/50). Pinning the grant to the original anonymous ID discards it when Google linking changes the ID.
- `ConsentOutbox` couples the local answer and the pending row in one SQLite transaction. Adoption retains both. Replace clears both. Sync can deliver only when the local account and cookie match, and a lost acknowledgment leaves the decision available to retry.

`server/src/consents/consent-phone.integration.test.ts` drives the phone actors, SQLite, and Worker routes backed by local D1. Use it when changing the mapping. The model covers one decision and two sign-in paths. The Worker sequence model lives in `check-consent-retries`. Trace file movement, ad attribution and eventual network availability are outside this model.
