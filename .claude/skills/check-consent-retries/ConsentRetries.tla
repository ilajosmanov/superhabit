---- MODULE ConsentRetries ----
EXTENDS Naturals

CONSTANT HistoricalReplay
Decisions == 1..3
Grants == {1, 3}
VARIABLES delivered, shared
vars == <<delivered, shared>>

Init ==
    /\ delivered = {}
    /\ shared = FALSE

Apply ==
    \E id \in Decisions:
        /\ delivered' = delivered \cup {id}
        /\ shared' = IF HistoricalReplay \/ (\A prior \in delivered: prior < id)
                      THEN id \in Grants ELSE shared

Next == Apply
Spec == Init /\ [][Next]_vars

LatestAnswerStands ==
    \A id \in delivered:
        (\A prior \in delivered: prior <= id) => (shared = (id \in Grants))
====
