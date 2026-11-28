---- MODULE ArenaPublish ----
EXTENDS Naturals

CONSTANTS CloseEmpty, SeatOnlyOnInsert
Requests == {"first", "retry"}

VARIABLES requests, arena, seat, refunds
vars == <<requests, arena, seat, refunds>>

Init ==
    /\ requests = [r \in Requests |-> "unread"]
    /\ arena = "absent"
    /\ seat = FALSE
    /\ refunds = 0

ReadPublish(r) ==
    /\ requests[r] = "unread"
    /\ requests' = [requests EXCEPT ![r] = IF arena = "absent" THEN "pending" ELSE "done"]
    /\ UNCHANGED <<arena, seat, refunds>>

WritePublish(r) ==
    /\ requests[r] = "pending"
    /\ LET inserted == arena = "absent"
       IN /\ arena' = IF inserted THEN "open" ELSE arena
          /\ seat' = (seat \/ inserted \/ (~SeatOnlyOnInsert /\ arena # "absent" /\ ~seat))
    /\ requests' = [requests EXCEPT ![r] = "done"]
    /\ UNCHANGED refunds

LeaveLast ==
    /\ arena = "open"
    /\ seat
    /\ arena' = IF CloseEmpty THEN "cancelled" ELSE arena
    /\ seat' = FALSE
    /\ refunds' = refunds + 1
    /\ UNCHANGED requests

Next == (\E r \in Requests : ReadPublish(r) \/ WritePublish(r)) \/ LeaveLast
Spec == Init /\ [][Next]_vars

NoEmptyWaitingArena == arena = "open" => seat
StakedOnce == arena # "absent" => (IF seat THEN 1 ELSE 0) + refunds = 1
====
