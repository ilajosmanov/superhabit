---- MODULE SyncBudget ----
EXTENDS Naturals

CONSTANTS RememberLimit, PullAtLimit
VARIABLES day, phase, queued, retryDay, refusals, owesPull

vars == <<day, phase, queued, retryDay, refusals, owesPull>>

Init ==
    /\ day = 1
    /\ phase = "idle"
    /\ queued = TRUE
    /\ retryDay = 0
    /\ refusals = 0
    /\ owesPull = FALSE

StartRound ==
    /\ phase = "idle"
    /\ phase' = IF queued /\ day >= retryDay THEN "sending" ELSE "pulling"
    /\ owesPull' = TRUE
    /\ UNCHANGED <<day, queued, retryDay, refusals>>

OverBudget ==
    /\ phase = "sending"
    /\ day = 1
    /\ refusals < 2
    /\ refusals' = refusals + 1
    /\ retryDay' = IF RememberLimit THEN 2 ELSE retryDay
    /\ phase' = IF PullAtLimit THEN "pulling" ELSE "idle"
    /\ UNCHANGED <<day, queued, owesPull>>

AcceptSend ==
    /\ phase = "sending"
    /\ day = 2
    /\ queued' = FALSE
    /\ phase' = "pulling"
    /\ UNCHANGED <<day, retryDay, refusals, owesPull>>

Pull ==
    /\ phase = "pulling"
    /\ phase' = "idle"
    /\ owesPull' = FALSE
    /\ UNCHANGED <<day, queued, retryDay, refusals>>

Midnight ==
    /\ day = 1
    /\ day' = 2
    /\ UNCHANGED <<phase, queued, retryDay, refusals, owesPull>>

Next == StartRound \/ OverBudget \/ AcceptSend \/ Pull \/ Midnight

Spec ==
    /\ Init /\ [][Next]_vars
    /\ WF_vars(Midnight) /\ WF_vars(StartRound) /\ WF_vars(AcceptSend) /\ WF_vars(Pull)

PullNotDropped == phase = "idle" => ~owesPull
NoRepeatedRefusal == refusals <= 1
UploadsResume == <>~queued
====
