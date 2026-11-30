---- MODULE ConsentOutbox ----
CONSTANT Mode

VARIABLES scenario, owner, cookie, intent, kept, queued, applied, connected
vars == <<scenario, owner, cookie, intent, kept, queued, applied, connected>>

Init ==
    /\ scenario \in {"link", "replace"}
    /\ owner = IF scenario = "link" THEN "anonymous" ELSE "old"
    /\ cookie = owner
    /\ intent = "none"
    /\ kept = FALSE
    /\ queued = FALSE
    /\ applied = {}
    /\ connected = TRUE

TapYes ==
    /\ intent = "none"
    /\ owner \in {"anonymous", "old"}
    /\ intent' = owner
    /\ kept' = (Mode = "outbox")
    /\ queued' = TRUE
    /\ UNCHANGED <<scenario, owner, cookie, applied, connected>>

LoseNetwork ==
    /\ connected' = ~connected
    /\ UNCHANGED <<scenario, owner, cookie, intent, kept, queued, applied>>

GoogleLinks ==
    /\ owner = "anonymous"
    /\ owner' = "google"
    /\ cookie' = "google"
    /\ queued' = IF Mode = "pinned" THEN FALSE ELSE queued
    /\ applied' = IF "anonymous" \in applied THEN (applied \ {"anonymous"}) \cup {"google"} ELSE applied
    /\ UNCHANGED <<scenario, intent, kept, connected>>

GoogleOffersReplace ==
    /\ owner = "old" /\ cookie = owner
    /\ cookie' = "other"
    /\ UNCHANGED <<scenario, owner, intent, kept, queued, applied, connected>>

Replace ==
    /\ owner = "old" /\ cookie = "other"
    /\ owner' = cookie
    /\ kept' = FALSE
    /\ queued' = FALSE
    /\ UNCHANGED <<scenario, cookie, intent, applied, connected>>

Deliver ==
    /\ connected /\ queued
    /\ cookie = owner \/ Mode = "direct"
    /\ applied' = applied \cup {cookie}
    /\ queued' \in {FALSE, TRUE}
    /\ UNCHANGED <<scenario, owner, cookie, intent, kept, connected>>

Next == TapYes \/ LoseNetwork \/ GoogleLinks \/ GoogleOffersReplace \/ Replace \/ Deliver
Spec == Init /\ [][Next]_vars

NoCrossAccountGrant == "other" \notin applied
AnswerSurvivesLink ==
    (scenario = "link" /\ owner = "google" /\ intent = "anonymous") => (kept /\ (queued \/ "google" \in applied))
====
