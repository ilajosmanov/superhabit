---- MODULE VideoRemovals ----
EXTENDS Naturals

CONSTANTS Protocol, Drains, MaxSequence

VARIABLES object, kept, queued, sequence, legacy, reads, deleted

vars == <<object, kept, queued, sequence, legacy, reads, deleted>>

Init ==
    /\ object = TRUE /\ kept = TRUE
    /\ queued = 0 /\ sequence = 0 /\ legacy = FALSE
    /\ reads = [d \in Drains |-> 0] /\ deleted = {}

Recoverable == object /\ ~kept => queued # 0 \/ legacy

DropVideos ==
    /\ kept /\ sequence < MaxSequence
    /\ kept' = FALSE
    /\ IF Protocol = "rowsFirst"
       THEN legacy' = TRUE /\ UNCHANGED <<queued, sequence>>
       ELSE sequence' = sequence + 1 /\ queued' = sequence' /\ UNCHANGED legacy
    /\ UNCHANGED <<object, reads, deleted>>

LegacyDeleteFails ==
    /\ legacy /\ legacy' = FALSE
    /\ UNCHANGED <<object, kept, queued, sequence, reads, deleted>>

ReadRemoval(d) ==
    /\ queued # 0 /\ ~kept /\ reads[d] = 0
    /\ reads' = [reads EXCEPT ![d] = queued]
    /\ UNCHANGED <<object, kept, queued, sequence, legacy, deleted>>

DeleteObject(d) ==
    /\ reads[d] # 0 /\ d \notin deleted /\ ~kept
    /\ object' = FALSE /\ deleted' = deleted \cup {d}
    /\ UNCHANGED <<kept, queued, sequence, legacy, reads>>

AcknowledgeRemoval(d) ==
    /\ d \in deleted
    /\ queued' = IF Protocol = "byKey" \/ queued = reads[d] THEN 0 ELSE queued
    /\ reads' = [reads EXCEPT ![d] = 0] /\ deleted' = deleted \ {d}
    /\ UNCHANGED <<object, kept, sequence, legacy>>

DrainStops(d) ==
    /\ reads[d] # 0
    /\ reads' = [reads EXCEPT ![d] = 0] /\ deleted' = deleted \ {d}
    /\ UNCHANGED <<object, kept, queued, sequence, legacy>>

RefusedUpload ==
    /\ ~object /\ ~kept /\ sequence < MaxSequence
    /\ object' = TRUE /\ sequence' = sequence + 1 /\ queued' = sequence'
    /\ UNCHANGED <<kept, legacy, reads, deleted>>

NoMoreWork ==
    /\ ~object /\ queued = 0 /\ \A d \in Drains : reads[d] = 0
    /\ UNCHANGED vars

Next ==
    \/ DropVideos \/ LegacyDeleteFails \/ RefusedUpload \/ NoMoreWork
    \/ \E d \in Drains : ReadRemoval(d) \/ DeleteObject(d) \/ AcknowledgeRemoval(d) \/ DrainStops(d)

Spec == Init /\ [][Next]_vars

====
