---- MODULE CoachRetries ----

CONSTANT PersistJoinedAsk

VARIABLES running, joined, boundJob, retryReply, jobs

vars == <<running, joined, boundJob, retryReply, jobs>>

Init ==
    /\ running = TRUE /\ joined = FALSE
    /\ boundJob = "none" /\ retryReply = "none" /\ jobs = {"first"}

JoinAndLoseReply ==
    /\ running /\ ~joined /\ joined' = TRUE
    /\ boundJob' = IF PersistJoinedAsk THEN "first" ELSE "none"
    /\ UNCHANGED <<running, retryReply, jobs>>

Finish ==
    /\ running /\ running' = FALSE
    /\ UNCHANGED <<joined, boundJob, retryReply, jobs>>

Retry ==
    /\ joined
    /\ IF boundJob # "none" \/ running
       THEN /\ retryReply' = IF boundJob # "none" THEN boundJob ELSE "first"
            /\ UNCHANGED <<boundJob, jobs>>
       ELSE /\ boundJob' = "second" /\ retryReply' = "second"
            /\ jobs' = jobs \cup {"second"}
    /\ UNCHANGED <<running, joined>>

Idle == ~running /\ UNCHANGED vars

Next == JoinAndLoseReply \/ Finish \/ Retry \/ Idle
Spec == Init /\ [][Next]_vars
SameAsk == jobs = {"first"} /\ retryReply \in {"none", "first"}

====
