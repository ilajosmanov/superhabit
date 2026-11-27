---
name: check-workout-decision
description: Model-check Done and Discard after a workout, including retries when SQLite rejects a write. Use when changing the finished decision in workout/session/session.ts, workoutLog, saveWorkout, or discardWorkout.
---

# Check the workout decision

The finished screen leaves once. Done leaves after the workout and its sync entry are saved. Discard leaves after the workout is gone. A failed write leaves the workout available to try again.

Run `.claude/skills/check-workout-decision/check.sh` with Java 17+. CI uses the same pinned TLC runner. Read unexpected traces with pstack's `/statechart`.

| Configuration                | Required result                                                                                                                                                                                                      |
| ---------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `HistoricalSaveAfterDiscard` | `FinishedAsPromised` fails. Discard deleted the workout, then Done got a second success for a save that found no row. Before `94cb379`, the Done handler checked the saved flag without checking the discarded flag. |
| `ExitOnWriteFailure`         | `FinishedAsPromised` fails after `WriteFailure` when the screen leaves a workout whose write failed.                                                                                                                 |
| `WorkoutDecision`            | Every reachable state satisfies `FinishedAsPromised`.                                                                                                                                                                |

Checked against `645c0f238635e5bdcba9cc3d3c10587e126a1cef`. `Choose` and `Respond` map to `finished.decision` in `src/workout/session/session.ts`. `WriteSuccess` and `WriteFailure` map to the synchronous SQLite calls from `src/workout/log.ts`, implemented by `saveWorkout` and `discardWorkout` in `src/workout/store.ts`. Save commits the row and outbox entry together. Discard deletes the open row. The log replies when the call returns or throws.

The model begins with one open workout that has a saved set. It explores both decisions and one failed write before a retry. Set writes, media cleanup, camera behavior and startup recovery sit outside this model.

Run `vp test run src/workout/session/session-steps.test.ts src/workout/log.test.ts`. The session tests drive the real machine and SQLite. To replay the historical mistake in a scratch change, allow `discarded` to handle `save` by taking the same transition as `reviewing`. To replay the failure mistake, send `discarding` to `discarded` on `logFailed`. Restore the code and rerun the checks before updating the recorded commit.
