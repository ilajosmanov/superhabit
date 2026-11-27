---
name: check-arena-publish
description: Model-check arena publishing and organizer stakes when the last member leaves during a publish retry. Use when changing publish, inserted, or the waiting refund in server/src/arenas/store.ts.
---

# Check arena publishing

A waiting arena closes when its last member leaves. A retry of its original publish must leave the seat empty and the original stake refunded.

Run `.claude/skills/check-arena-publish/check.sh` with Java 17+. CI uses the same pinned TLC runner. Read unexpected traces with pstack's `/statechart`.

| Configuration            | Required result                                                                                                                                                                  |
| ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `HistoricalEmptyArena`   | `NoEmptyWaitingArena` fails at `LeaveLast`. Before `4869080`, the last departure refunded the stake and left the empty arena open.                                               |
| `HistoricalPublishRetry` | `StakedOnce` fails at `WritePublish`. Two requests saw no arena. One published, the last member left, and the delayed request seated the organizer again in the cancelled arena. |
| `ArenaPublish`           | Every reachable state passes both invariants.                                                                                                                                    |

Checked against `13bdd24dd9cb891c4ee7c8aa6d6d937eda2c9ad1`. `ReadPublish` is the existence check in `publish`. `WritePublish` is the atomic batch in `inserted`: the seat insert depends on the arena insert changing a row. `LeaveLast` is the refund, departure and empty-arena cancellation in the same batch in `leave`.

The model covers one arena, its organizer as the sole member, two eligible publish requests for the same ID, and a departure while the organizer is waiting but the arena has started somewhere. It abstracts the stake to one unit and counts refund records. Joining, judging, deletion, request status codes and failed D1 batches are outside its scope.

Run `vp test run server/src/arenas/requests.integration.test.ts server/src/arenas/arenas.integration.test.ts`. The Worker tests drive the real D1 batches and read the result through the invite and overview routes. In a scratch change, restore the earlier seat insert from `13bdd24^` to reproduce the extra seat. Remove the empty-arena cancellation from the refund batch to reproduce the old waiting arena. Restore the code, rerun both checks, and update the recorded commit if the model still matches.
