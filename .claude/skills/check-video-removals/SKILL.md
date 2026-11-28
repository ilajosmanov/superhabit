---
name: check-video-removals
description: Model-check recovery when video deletion, a failed R2 call, and a second cleanup of the same key interleave. Use when changing dropVideos, removeQueued, queueUnkept, or videoRemovals.
---

# Check video removal recovery

Once a deletion drops its D1 row, any surviving object must still have a path to deletion. Otherwise a failed R2 call can leave a deleted user's video in storage indefinitely.

Run `.claude/skills/check-video-removals/check.sh` with Java 17+. CI runs the same command using the pinned TLC runner. The command checks three configurations:

| Configuration         | Required result                                                                                                                                                               |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `HistoricalRowsFirst` | `Recoverable` fails after `LegacyDeleteFails`. In `57aa6ec^` the row was gone and the surviving object lived under the pre-merge anonymous prefix, outside a retry's listing. |
| `AckByKey`            | `Recoverable` fails at `AcknowledgeRemoval`. A drain that already deleted the key acknowledges after a refused upload queues that key again.                                  |
| `VideoRemovals`       | Every reachable state satisfies `Recoverable`.                                                                                                                                |

Read an unexpected result with pstack's `/statechart`. Use the failure's action and values to find the corresponding request, database write, or storage call.

## What the actions cover

The implementation was checked at `d88db26862813e28870429ca945f7aaf7039ef4c`. These actions refer to `server/src/videos/store.ts`:

- `DropVideos` captures the D1 batch in `dropVideos`. The batch queues the pre-merge key before deleting its only row.
- `ReadRemoval`, `DeleteObject`, `AcknowledgeRemoval`, and `DrainStops` follow `removeQueued`. The D1 read, R2 delete, and D1 acknowledgement can each be interrupted. The acknowledgement uses the sequence read by that drain.
- `RefusedUpload` represents a late upload and the completed `queueUnkept` write. The queue replaces the entry with a fresh sequence.

The model covers one already-known key, a request and a Cron drain, and three successive queue entries. It checks that the queue retains the work after failures and overlapping drains. It assumes every reuploaded object in the model reaches the refused confirmation. Presigned uploads that never confirm and a retained take confirmed between a drain's read and delete are outside this model. Completion time depends on R2 becoming available and Cron running.

To check a product change, follow each changed step in `server/src/videos/store.ts`, update these actions, and rerun the three configurations. Also run `vp test run server/src/videos/videos.integration.test.ts`. The integration tests drive Worker HTTP requests and Cron against local D1 and R2. Remove `queueRemovals(db, theirs)` in a scratch checkout to reproduce the old orphaned merged video. Change file acknowledgement to key matching to reproduce the stale-drain failure. Restore the working code, rerun the checks, then update the commit recorded above.
