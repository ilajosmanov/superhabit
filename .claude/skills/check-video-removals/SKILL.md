---
name: check-video-removals
description: Model-check that published video backups stay readable and retired uploads are reclaimed across D1 and R2.
---

# Check video backup and removal

A phone can reclaim its local video once confirmation publishes a complete object and returns
success. The published key must keep its object. A successful delete makes its previous upload generation
ineligible. Recurring reconciliation must remove retired and unreferenced multipart parts and
objects, including legacy PUTs that land after an earlier sweep.

Run `.claude/skills/check-video-removals/check.sh` with Java 17+. CI uses the same pinned TLC
runner.

| Configuration         | Required result                                                                                        |
| --------------------- | ------------------------------------------------------------------------------------------------------ |
| `HistoricalRowsFirst` | `Recoverable` fails at `LegacyDeleteFails` in the original queue model.                                |
| `AckByKey`            | `Recoverable` fails at `AcknowledgeRemoval` in the original queue model.                               |
| `VideoRemovals`       | The pre-multipart sequence-based queue satisfies its historical `Recoverable` property.                |
| `WithoutCutoff`       | `PublishedExists` fails after a stale `Publish` and a sweep's R2 deletion.                             |
| `WithoutGeneration`   | `NoStaleGeneration` fails when a paused confirmation publishes after deletion and re-enable.           |
| `AckRetired`          | `NoUnpublishedAck` fails when confirmation acknowledges a retired replacement using an earlier backup. |
| `OldWriter`           | `NoLegacyPublication` fails when an in-flight old confirmation replaces a published multipart key.     |
| `MultipartVideos`     | The four safety invariants and `EventuallyReclaimed` hold.                                             |

## Model and Worker

The multipart model describes product commit `aa35251691c836e1e463da98c960849d61ad5357`.
The original queue model records the implementation at `d88db26862813e28870429ca945f7aaf7039ef4c`
and is kept for its historical counterexamples.

- `Issue`, `StartPut`, `FinishPut`, and `Complete` describe issuance and one-part completion in
  `server/src/videos/multipart.ts`. Completion closes the upload ID. A previously authorized
  request can remain in flight after deletion or advancement of the cutoff.
- `ReadForConfirm` captures the newest eligible object observed by `landedVideo` in
  `server/src/videos/store.ts`. `Publish` is the D1 batch and its successful acknowledgement in
  `keepVideo`. The current generation and cutoff are checked in the same write as the row and its
  sync change. D1 assigns increasing key order at issuance, including when two links are issued
  at the same clock time. The higher ordered key represents a newer replacement for the same take.
  `AckRetired` models the old success path when the new upload was retired and an earlier copy
  remained available. The current endpoint returns a retryable response in that case.
- `DropVideos` removes the rows and changes the generation atomically. `EnableBackup` represents
  the sync update that enables backups without changing the generation. `MergeAccount` moves
  the reference without changing the key. `DeleteAccount` removes the reference and its owner.
- `AdvanceCutoff` corresponds to the first D1 write of `sweepVideos`. `InspectObject` and
  `InspectUpload` correspond to the primary D1 reference and retirement check in `collectible`.
  The R2 operations `DeleteObject` and `AbortUpload` can be interrupted independently of that
  check. `LegacyPutLandsLate` represents a previously authorized PUT to a retired legacy key.
- `PublishLegacy` models an old Worker completing a confirmation across the cutover. The migration
  requires zero referenced legacy keys and drops the table that the old D1 batch needs. Already-issued
  R2 requests can still create orphaned legacy objects, which the ordinary sweep revisits.

The model allows two attempts for one take, one generation change, one merge or deletion, one late
legacy PUT, and one interrupted R2 operation at a time. It starts after a successful cutover. It
assumes the sweep can eventually advance the cutoff, revisit every key and finish its operations.
It abstracts pagination, timing deadlines, entitlement checks, the two separate R2 discovery lists,
and the SQL preflight and wire details. The old queue's `Recoverable` property permits the queue to
represent remaining work. The multipart model checks eventual physical reclamation under fair
reconciliation.

Run the Worker behavior checks alongside the model:

```bash
vp test run --project integration server/src/videos/videos.integration.test.ts server/src/account/account.integration.test.ts
```

The integration cases pause after R2 completion and before publication. Removing either D1 guard
makes its corresponding confirmation return 204. Restoring success based on the previous copy makes
the retired replacement test return 204. Keeping the old queue table lets the old confirmation batch
commit in the cutover test. The SQL test verifies that the migration refuses a legacy key
and preserves a reference at a multipart key. Use these cases to distinguish product failures
from model drift.
