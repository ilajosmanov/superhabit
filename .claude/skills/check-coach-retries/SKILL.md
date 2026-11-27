---
name: check-coach-retries
description: Model-check that a Coach request that joins a running job still names that job after a lost response. Use when changing start, askedBefore, or the identity of a Coach request or job.
---

# Check Coach retries

After a Coach request joins an existing job, retrying the same id must return the original job and start no additional paid work.

Run `.claude/skills/check-coach-retries/check.sh` with Java 17+. CI requires the historical model to violate `SameAsk` at `Retry` and the current model to pass. In `645c0f2`, two phones could ask at once, the second response could be lost, and the first job could finish before the second phone retried. That retry started a new job. Read model traces with pstack's `/statechart`.

The actions were confirmed against `a8b6d106d07da1a812528bbda9d7581c0d4b2130`. `JoinAndLoseReply` models the `start` branch in `server/src/coach/jobs.ts` that attaches to a running job. The current branch records the request id and target in D1 before answering. `Finish` models a job's status changing from `running` to a terminal state in `server/src/coach/workflow.ts`. `Retry` models `askedBefore` looking up the same id, with a new job possible only in the historical configuration. The model covers one account and one running job with one joining request and any number of retries. Review replacement, account changes and provider failures are separate behaviors covered by Worker integration tests.

Run `vp test run server/src/coach/coach.integration.test.ts` to check the HTTP routes, local D1, and workflow effects. On a scratch change, remove the join's D1 write and return the running job directly to reproduce the previous behavior. The lost-response test must fail on the first retry after completion. Restore the write, rerun both checks, and record the product commit confirmed against these actions.
