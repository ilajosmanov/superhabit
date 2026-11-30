---
name: check-consent-retries
description: Check the consent delivery model when changing the Worker consent endpoint, delivery sequences or delivery order.
---

Run `./.claude/skills/check-consent-retries/check.sh` from the repository root. CI runs the same command.

The Worker changes consent and records the installation's sequence in one D1 transaction. The model
allows any delivery order, including duplicates. `HistoricalReplay` restores the previous behavior,
where a late Yes could reactivate sharing after No. The inverse replay must preserve a fresh Yes.
The Worker HTTP test in `server/src/consents/consents.integration.test.ts` exercises both against D1.
The first assertion failed on the previous Worker, which returned an active consent after the old
Yes.

The model uses one account, one consent kind and three answers. It covers authorization changes in D1. R2 cleanup and Meta delivery are outside its scope.
