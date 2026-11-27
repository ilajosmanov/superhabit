---- MODULE WorkoutDecision ----
EXTENDS Naturals

CONSTANTS SaveAfterDiscard, ExitOnWriteFailure
Commands == {"save", "discard"}

VARIABLES decision, row, queued, result, canFail, exits
vars == <<decision, row, queued, result, canFail, exits>>

Init ==
    /\ decision = "reviewing"
    /\ row = "open"
    /\ queued = FALSE
    /\ result = "none"
    /\ canFail = TRUE
    /\ exits = 0

Choose(command) ==
    /\ (decision = "reviewing" \/ (SaveAfterDiscard /\ decision = "discarded" /\ command = "save"))
    /\ decision' = command
    /\ UNCHANGED <<row, queued, result, canFail, exits>>

WriteSuccess ==
    /\ decision \in Commands
    /\ result = "none"
    /\ row' = IF row # "open" THEN row ELSE IF decision = "save" THEN "done" ELSE "absent"
    /\ queued' = (queued \/ row' = "done")
    /\ result' = "ok"
    /\ UNCHANGED <<decision, canFail, exits>>

WriteFailure ==
    /\ decision \in Commands
    /\ result = "none"
    /\ row = "open"
    /\ canFail
    /\ result' = "failed"
    /\ canFail' = FALSE
    /\ UNCHANGED <<decision, row, queued, exits>>

Respond ==
    /\ result \in {"ok", "failed"}
    /\ LET leave == (result = "ok" \/ ExitOnWriteFailure)
       IN /\ decision' = IF ~leave THEN "reviewing" ELSE IF decision = "save" THEN "kept" ELSE "discarded"
          /\ exits' = exits + (IF leave THEN 1 ELSE 0)
    /\ result' = "none"
    /\ UNCHANGED <<row, queued, canFail>>

Next == (\E command \in Commands : Choose(command)) \/ WriteSuccess \/ WriteFailure \/ Respond
Spec == Init /\ [][Next]_vars

FinishedAsPromised ==
    /\ exits <= 1
    /\ (decision = "kept" => row = "done" /\ queued)
    /\ (decision = "discarded" => row = "absent" /\ ~queued)
====
