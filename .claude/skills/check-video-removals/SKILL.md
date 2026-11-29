---
name: check-video-removals
description: Model-check that published video backups stay readable and retired uploads are reclaimed across D1 and R2.
---

# Check video backup and removal

A phone can reclaim its local video once the server publishes a video row. The published key
must keep its complete object. A successful delete makes its previous upload generation
ineligible. Recurring reconciliation must remove retired and unreferenced multipart parts and
objects, including legacy PUTs that land after an earlier sweep.

Run `.claude/skills/check-video-removals/check.sh` with Java 17+. CI uses the same pinned TLC
runner.

| Configuration         | Required result                                                                              |
| --------------------- | -------------------------------------------------------------------------------------------- |
| `HistoricalRowsFirst` | `Recoverable` fails at `LegacyDeleteFails` in the original queue model.                      |
| `AckByKey`            | `Recoverable` fails at `AcknowledgeRemoval` in the original queue model.                     |
| `VideoRemovals`       | The pre-multipart sequence-based queue satisfies its historical `Recoverable` property.      |
| `WithoutCutoff`       | `PublishedExists` fails after a stale `Publish` and a sweep's R2 deletion.                   |
| `WithoutGeneration`   | `NoStaleGeneration` fails when a paused confirmation publishes after deletion and re-enable. |
| `MultipartVideos`     | `PublishedExists`, `NoStaleGeneration`, and `EventuallyReclaimed` hold.                      |

## Model and Worker

The multipart model describes product commit `5e6d48949f6ce060c363d4958f6eac1904ecb0d4`.
The original queue model records the implementation at `d88db26862813e28870429ca945f7aaf7039ef4c`
and is kept for its historical counterexamples.

- `Issue`, `StartPut`, `FinishPut`, and `Complete` describe issuance and one-part completion in
  `server/src/videos/multipart.ts`. Completion closes the upload ID. A previously authorized
  request can remain in flight after deletion or advancement of the cutoff.
- `ReadForConfirm` captures the object observed by `landedVideo` in `server/src/videos/store.ts`.
  `Publish` is the D1 batch in `keepVideo`. The current generation and cutoff are checked in
  the same write as the row and its sync change. D1 assigns increasing key order at issuance,
  including when two links are issued at the same clock time. The higher ordered key represents
  a newer replacement for the same take.
- `DropVideos` removes the rows and changes the generation atomically. `EnableBackup` represents
  the sync update that enables backups without changing the generation. `MergeAccount` moves
  the reference without changing the key. `DeleteAccount` removes the reference and its owner.
- `AdvanceCutoff` corresponds to the first D1 write of `sweepVideos`. `InspectObject` and
  `InspectUpload` correspond to the primary D1 reference and retirement check in `collectible`.
  The R2 operations `DeleteObject` and `AbortUpload` can be interrupted independently of that
  check. `LegacyPutLandsLate` represents a previously authorized PUT into the retired namespace.

The model allows two multipart attempts for one take, one backup generation change, one account
merge or deletion, one late legacy PUT, and one interrupted R2 operation at a time. It assumes the
sweep can eventually advance the cutoff, revisit every key and finish its operations. It abstracts
page sizes and checkpoints, entitlement checks, legacy copying and R2 signing/ETags. It assumes
legacy references are already protected by the rollout lock or sealed at their new keys. The old
queue's `Recoverable` property permits the queue to represent remaining work. The multipart model
checks eventual physical reclamation under fair reconciliation because the new sweep derives the
work from storage.

Run the Worker behavior checks alongside the model:

```bash
vp test run --project integration server/src/videos/videos.integration.test.ts server/src/account/account.integration.test.ts
```

The integration cases pause after R2 completion and before publication. Removing the cutoff
check or the generation check must make its corresponding confirmation incorrectly return 204.
Use the Worker run to distinguish a product failure from drift in the model.
