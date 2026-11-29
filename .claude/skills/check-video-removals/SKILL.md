---
name: check-video-removals
description: Model-check video backups when upload, confirmation, deletion, R2 failure, and cleanup overlap. Use when changing the video's signed-link, confirmation, removal queue, or Cron protocol.
---

# Check video backup and removal

Run `.claude/skills/check-video-removals/check.sh` with Java 17+. CI runs this command with pinned TLC. Also run `vp test run --project integration server/src/videos` for Worker requests and Cron with local D1 and R2.

| Configuration                     | Required result                                                                                                                                    |
| --------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| `HistoricalRowsFirst`             | `Recoverable` fails at `LegacyDeleteFails`. In `57aa6ec^` deletion lost the only reference to a moved object under the pre-merge anonymous prefix. |
| `AckByKey`                        | `Recoverable` fails when an older drain acknowledges a key after a new removal was queued for it.                                                  |
| `VideoRemovals`                   | Every reachable state satisfies `Recoverable`.                                                                                                     |
| `HistoricalUploadedTakeSurvives`  | `UploadedTakeSurvives` fails when a drain deletes a replacement before confirmation, reproducing the first #51 race.                               |
| `HistoricalConfirmedTakeSurvives` | `ConfirmedTakeSurvives` fails when confirmation commits based on a HEAD that preceded deletion, reproducing the second #51 race.                   |
| `WithoutReservationCheck`         | `NoRetiredConfirmation` fails when a confirmation commits after the upload was revoked.                                                            |
| `VideoUploadKeys`                 | The current protocol satisfies all three upload invariants.                                                                                        |

## Map the trace to the code

- `VideoRemovals` covers one known key, two drains and three queue entries. `DropVideos` is the D1 batch. `ReadRemoval`, `DeleteObject`, `AcknowledgeRemoval` and `DrainStops` are the D1 read, R2 operation, sequence-specific D1 acknowledgement and interruption in `removeQueued`. `RefusedUpload` models the renewed cleanup of a late upload by `queueUnkept`.
- `VideoUploadKeys` covers one take, its original object, one replacement, and a drain. `IssueReplacement` is `uploadLink`. `ReadHead` is the R2 HEAD and `KeepReplacement` the D1 batch in `keepVideo`. `RetirePending` is revocation in `dropVideos` or expiry in Cron. Completion rechecks the exact key in D1 after HEAD. The historical confirmation replay constrains the commit to after the drain.
- The Worker tests also exercise late writes on a still-valid signed link and the separate expiry pass. An R2 PUT that completes after the expiry cleanup has already run falls outside the model. Cleanup depends on R2 recovering and Cron running.

When changing the protocol, match each model action to the D1 or R2 call that implements it. Run the historical configurations and exercise the same failure in the Worker test. In a scratch checkout, removing `queueRemovals(db, theirs)` exposes an orphaned merged video, acknowledging by key loses a fresh entry, and changing the listed-key insert to `insert or ignore` loses a second deletion issued during an earlier drain.
