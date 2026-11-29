---- MODULE VideoUploadKeys ----
EXTENDS Naturals

CONSTANTS ReuseKey, CheckReservation

VARIABLES files, kept, retired, drain, pending, issued, uploaded, headed

vars == <<files, kept, retired, drain, pending, issued, uploaded, headed>>

Init ==
    /\ files = {1} /\ kept = 1
    /\ retired = {} /\ drain = 0
    /\ pending = 0 /\ issued = FALSE /\ uploaded = FALSE /\ headed = 0

UploadedTakeSurvives == uploaded /\ pending # 0 => pending \in files
ConfirmedTakeSurvives == kept # 0 => kept \in files
NoRetiredConfirmation == kept \notin retired
ConfirmAfterDrain == ~issued \/ kept = 0 \/ drain = 0

DropKept ==
    /\ kept # 0
    /\ retired' = retired \cup {kept} /\ kept' = 0
    /\ UNCHANGED <<files, drain, pending, issued, uploaded, headed>>

IssueReplacement ==
    /\ kept = 0 /\ ~issued
    /\ pending' = IF ReuseKey THEN 1 ELSE 2
    /\ issued' = TRUE
    /\ UNCHANGED <<files, kept, retired, drain, uploaded, headed>>

UploadReplacement ==
    /\ pending # 0 /\ ~uploaded
    /\ files' = files \cup {pending} /\ uploaded' = TRUE
    /\ UNCHANGED <<kept, retired, drain, pending, issued, headed>>

ReadHead ==
    /\ uploaded /\ pending \in files /\ headed = 0
    /\ headed' = pending
    /\ UNCHANGED <<files, kept, retired, drain, pending, issued, uploaded>>

KeepReplacement ==
    /\ headed # 0 /\ (~CheckReservation \/ headed = pending)
    /\ kept' = headed /\ pending' = 0 /\ headed' = 0
    /\ UNCHANGED <<files, retired, drain, issued, uploaded>>

RetirePending ==
    /\ pending # 0
    /\ retired' = retired \cup {pending} /\ pending' = 0
    /\ UNCHANGED <<files, kept, drain, issued, uploaded, headed>>

ReadRemoval ==
    /\ drain = 0
    /\ \E key \in retired : key # kept /\ drain' = key
    /\ UNCHANGED <<files, kept, retired, pending, issued, uploaded, headed>>

DeleteObject ==
    /\ drain # 0
    /\ files' = files \ {drain} /\ drain' = 0
    /\ UNCHANGED <<kept, retired, pending, issued, uploaded, headed>>

Next ==
    \/ DropKept \/ IssueReplacement \/ UploadReplacement \/ ReadHead
    \/ KeepReplacement \/ RetirePending \/ ReadRemoval \/ DeleteObject

Spec == Init /\ [][Next]_vars

====
