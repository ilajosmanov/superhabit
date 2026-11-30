---
name: check-sync-budget
description: Check that daily upload quotas do not stop Pro pulls, that rejected uploads wait until UTC midnight, and that queued uploads resume. Use when changing the sync round, outbox, or daily upload limit.
---

# Check the sync upload budget

Run `.claude/skills/check-sync-budget/check.sh` with Java 17+. CI checks the current protocol and two versions with the defects introduced by the daily quota in `4af4fbd`.

| Configuration              | Expected result                                                                         |
| -------------------------- | --------------------------------------------------------------------------------------- |
| `HistoricalPullBlocked`    | `PullNotDropped` fails when the upload refusal ends a round that owes a pull.           |
| `HistoricalRepeatedUpload` | `NoRepeatedRefusal` fails on another upload the same day after an acknowledged refusal. |
| `SyncBudget`               | Both invariants pass and the queued upload eventually succeeds.                         |

`StartRound` and `Pull` are the Pro pull path in `src/account/sync.ts`. `OverBudget` preserves the outbox and stores the worker's deadline in SQLite. `Midnight` advances the budget window in `server/src/sync/store.ts`. The model covers one Pro phone, one queued change, two UTC days and successful network delivery. The liveness property assumes the app runs a round after the budget resets and that sends and pulls can finish. Account switching, minute rate limits, and outages are outside this model.

Run `vp test run server/src/sync/sync-budget.integration.test.ts` to check the same window across the phone sync client, SQLite, Worker HTTP handlers and local D1. Removing the handling for the daily 429 must break the pull. Removing the stored deadline check must cause a second POST before midnight.
