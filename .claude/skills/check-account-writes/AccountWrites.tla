---- MODULE AccountWrites ----
EXTENDS FiniteSets, TLC

CONSTANTS Google, Anon, GrantRechecks

Local == "local"
None == "none"
Free == "free"
Users == Google \cup Anon

VARIABLES
    acct, signedOut, cookie, merged, usedAnon,
    syncT, cookieT, folderT, consentT,
    round, rOwner, rCookie,
    share, sOwner, sCookie,
    grant, gUser, gKind, wdraw, wOwner,
    signIn, target,
    ask, aKept, aUser,
    out, forget,
    hear, hOwner, hCookie,
    del, dOwner, dCookie,
    become, bUser,
    bad

phone == <<acct, signedOut, cookie, merged, usedAnon>>
turns == <<syncT, cookieT, folderT, consentT>>
roundV == <<round, rOwner, rCookie>>
shareV == <<share, sOwner, sCookie>>
consentV == <<grant, gUser, gKind, wdraw, wOwner>>
signInV == <<signIn, target>>
askV == <<ask, aKept, aUser>>
leaveV == <<out, forget>>
videoV == <<hear, hOwner, hCookie, del, dOwner, dCookie>>
becomeV == <<become, bUser>>
vars == <<phone, turns, roundV, shareV, consentV, signInV, askV, leaveV, videoV, becomeV, bad>>

Related(a, b) == a = b \/ <<a, b>> \in merged \/ <<b, a>> \in merged

Crossed(c, owner) == c \in Users /\ owner \in Users /\ ~Related(owner, c)

Write(c, owner, by) ==
    bad' = IF bad = {} /\ Crossed(c, owner)
           THEN {[by |-> by, cookie |-> c, data |-> owner]}
           ELSE bad

TypeOK ==
    /\ acct \in Users \cup {Local}
    /\ signedOut \in BOOLEAN
    /\ cookie \in Users \cup {None}
    /\ merged \subseteq Anon \X Google
    /\ usedAnon \subseteq Anon

NoCrossAccountWrite == bad = {}

Ready == forget = "idle" /\ signIn \notin {"clear", "adopt"}

SyncQueued == hear = "ask" \/ del = "send"

Init ==
    /\ acct = Local /\ signedOut = FALSE /\ cookie = None
    /\ merged = {} /\ usedAnon = {}
    /\ syncT = Free /\ cookieT = Free /\ folderT = Free /\ consentT = Free
    /\ round = "idle" /\ rOwner = None /\ rCookie = None
    /\ share = "idle" /\ sOwner = None /\ sCookie = None
    /\ grant = "idle" /\ gUser = None /\ gKind = "traces" /\ wdraw = "idle" /\ wOwner = None
    /\ signIn = "idle" /\ target = None
    /\ ask = "idle" /\ aKept = None /\ aUser = None
    /\ out = "idle" /\ forget = "idle"
    /\ hear = "idle" /\ hOwner = None /\ hCookie = None
    /\ del = "idle" /\ dOwner = None /\ dCookie = None
    /\ become = "idle" /\ bUser = None
    /\ bad = {}

BecomeStart ==
    /\ become = "idle" /\ Ready /\ cookieT = Free /\ acct = Local
    /\ cookieT' = "become"
    /\ IF cookie \in Users
       THEN bUser' = cookie /\ become' = "adopt"
       ELSE become' = "anonIn" /\ UNCHANGED bUser
    /\ UNCHANGED <<phone, syncT, folderT, consentT, roundV, shareV, consentV, signInV, askV, leaveV, videoV, bad>>

BecomeAnonIn ==
    /\ become = "anonIn"
    /\ \E x \in Anon \ usedAnon :
        /\ cookie' = x /\ usedAnon' = usedAnon \cup {x}
        /\ \/ become' = "adopt" /\ bUser' = x /\ UNCHANGED cookieT
           \/ become' = "idle" /\ cookieT' = Free /\ UNCHANGED bUser
    /\ UNCHANGED <<acct, signedOut, merged, syncT, folderT, consentT, roundV, shareV, consentV, signInV, askV, leaveV, videoV, bad>>

BecomeAdopt ==
    /\ become = "adopt" /\ folderT = Free
    /\ IF acct = Local THEN acct' = bUser /\ signedOut' = FALSE ELSE UNCHANGED <<acct, signedOut>>
    /\ cookieT' = Free /\ become' = "idle" /\ bUser' = None
    /\ UNCHANGED <<cookie, merged, usedAnon, syncT, folderT, consentT, roundV, shareV, consentV, signInV, askV, leaveV, videoV, bad>>

RoundStart ==
    /\ round = "idle" /\ syncT = Free /\ ~SyncQueued /\ Ready
    /\ acct # Local /\ ~signedOut
    /\ syncT' = "round" /\ round' = "withdraw"
    /\ UNCHANGED <<phone, cookieT, folderT, consentT, rOwner, rCookie, shareV, consentV, signInV, askV, leaveV, becomeV, bad, videoV>>

RoundWithdraw ==
    /\ round = "withdraw" /\ consentT = Free
    /\ IF acct # Local /\ ~signedOut
       THEN /\ Write(cookie, acct, "tellWithdrawal")
            /\ consentT' = "round" /\ rOwner' = acct /\ round' = "withdrawNext"
       ELSE round' = "send" /\ UNCHANGED <<consentT, rOwner, bad>>
    /\ UNCHANGED <<phone, syncT, cookieT, folderT, rCookie, shareV, consentV, signInV, askV, leaveV, becomeV, videoV>>

RoundWithdrawNext ==
    /\ round = "withdrawNext"
    /\ IF acct = rOwner /\ ~signedOut THEN Write(cookie, acct, "tellWithdrawal next") ELSE UNCHANGED bad
    /\ consentT' = Free /\ rOwner' = None /\ round' = "send"
    /\ UNCHANGED <<phone, syncT, cookieT, folderT, rCookie, shareV, consentV, signInV, askV, leaveV, becomeV, videoV>>

RoundSend ==
    /\ round = "send"
    /\ Write(cookie, acct, "sendAll")
    /\ round' \in {"send", "pull", "done"}
    /\ UNCHANGED <<phone, turns, rOwner, rCookie, shareV, consentV, signInV, askV, leaveV, becomeV, videoV>>

RoundPull ==
    /\ round = "pull"
    /\ rOwner' = acct /\ rCookie' = cookie /\ round' = "keep"
    /\ UNCHANGED <<phone, turns, shareV, consentV, signInV, askV, leaveV, becomeV, bad, videoV>>

RoundKeep ==
    /\ round = "keep"
    /\ IF acct = rOwner /\ rCookie # None THEN Write(rCookie, acct, "keepPage") ELSE UNCHANGED bad
    /\ round' \in {"pull", "done"}
    /\ UNCHANGED <<phone, turns, rOwner, rCookie, shareV, consentV, signInV, askV, leaveV, becomeV, videoV>>

RoundDone ==
    /\ round = "done"
    /\ syncT' = Free /\ round' = "idle" /\ rOwner' = None /\ rCookie' = None
    /\ UNCHANGED <<phone, cookieT, folderT, consentT, shareV, consentV, signInV, askV, leaveV, becomeV, bad, videoV>>

ShareStart ==
    /\ share = "idle" /\ Ready /\ acct # Local /\ ~signedOut
    /\ sOwner' = acct /\ share' = "file"
    /\ UNCHANGED <<phone, turns, roundV, sCookie, consentV, signInV, askV, leaveV, becomeV, bad, videoV>>

ShareFile ==
    /\ share = "file" /\ syncT = Free
    /\ syncT' = "share" /\ sCookie' = cookie /\ share' = "upload"
    /\ UNCHANGED <<phone, cookieT, folderT, consentT, roundV, sOwner, consentV, signInV, askV, leaveV, becomeV, bad, videoV>>

ShareUpload ==
    /\ share = "upload"
    /\ IF acct = sOwner /\ ~signedOut THEN Write(sCookie, acct, "shareTraces") ELSE UNCHANGED bad
    /\ syncT' = Free /\ share' \in {"file", "idle"} /\ sCookie' = None
    /\ UNCHANGED <<phone, cookieT, folderT, consentT, roundV, sOwner, consentV, signInV, askV, leaveV, becomeV, videoV>>

GrantStart ==
    /\ grant = "idle" /\ Ready /\ consentT = Free
    /\ consentT' = "grant" /\ grant' = "anon" /\ gKind' \in {"traces", "ads"}
    /\ UNCHANGED <<phone, syncT, cookieT, folderT, roundV, shareV, gUser, wdraw, wOwner, signInV, askV, leaveV, becomeV, bad, videoV>>

GrantDone == grant' = "idle" /\ consentT' = Free /\ gUser' = None /\ gKind' = "traces"

Checked(sOut, owner) ==
    IF sOut
    THEN GrantDone /\ UNCHANGED bad
    ELSE IF gKind = "ads"
    THEN GrantDone /\ Write(cookie, owner, "grantAds")
    ELSE grant' = "tell" /\ UNCHANGED <<consentT, gUser, gKind, bad>>

GrantAnon ==
    /\ grant = "anon" /\ cookieT = Free
    /\ IF acct # Local
       THEN Checked(signedOut, acct) /\ UNCHANGED cookieT
       ELSE /\ cookieT' = "grant" /\ UNCHANGED <<consentT, gKind, bad>>
            /\ IF cookie \in Users
               THEN gUser' = cookie /\ grant' = "adopt"
               ELSE grant' = "anonIn" /\ UNCHANGED gUser
    /\ UNCHANGED <<phone, syncT, folderT, roundV, shareV, wdraw, wOwner, signInV, askV, leaveV, becomeV, videoV>>

GrantAnonIn ==
    /\ grant = "anonIn"
    /\ \E x \in Anon \ usedAnon :
        /\ cookie' = x /\ usedAnon' = usedAnon \cup {x} /\ gUser' = x
    /\ grant' = "adopt"
    /\ UNCHANGED <<acct, signedOut, merged, turns, roundV, shareV, gKind, wdraw, wOwner, signInV, askV, leaveV, becomeV, bad, videoV>>

GrantAdopt ==
    /\ grant = "adopt" /\ folderT = Free
    /\ IF acct = Local
       THEN acct' = gUser /\ signedOut' = FALSE /\ Checked(FALSE, gUser)
       ELSE UNCHANGED <<acct, signedOut>> /\ Checked(signedOut, acct)
    /\ cookieT' = Free
    /\ UNCHANGED <<cookie, merged, usedAnon, syncT, folderT, roundV, shareV, wdraw, wOwner, signInV, askV, leaveV, becomeV, videoV>>

GrantTell ==
    /\ grant = "tell"
    /\ IF GrantRechecks /\ signedOut THEN UNCHANGED bad ELSE Write(cookie, acct, "grant")
    /\ GrantDone
    /\ UNCHANGED <<phone, syncT, cookieT, folderT, roundV, shareV, wdraw, wOwner, signInV, askV, leaveV, becomeV, videoV>>

WithdrawStart ==
    /\ wdraw = "idle" /\ consentT = Free /\ acct # Local /\ ~signedOut
    /\ Write(cookie, acct, "withdraw")
    /\ consentT' = "withdraw" /\ wdraw' = "next" /\ wOwner' = acct
    /\ UNCHANGED <<phone, syncT, cookieT, folderT, roundV, shareV, grant, gUser, gKind, signInV, askV, leaveV, becomeV, videoV>>

WithdrawNext ==
    /\ wdraw = "next"
    /\ IF acct = wOwner /\ ~signedOut THEN Write(cookie, acct, "withdraw next") ELSE UNCHANGED bad
    /\ consentT' = Free /\ wdraw' = "idle" /\ wOwner' = None
    /\ UNCHANGED <<phone, syncT, cookieT, folderT, roundV, shareV, grant, gUser, gKind, signInV, askV, leaveV, becomeV, videoV>>

SignInStart(u) ==
    /\ signIn = "idle" /\ Ready /\ syncT = Free /\ ~SyncQueued /\ cookieT = Free /\ del = "idle"
    /\ (acct \in Anon \cup {Local} \/ signedOut)
    /\ syncT' = "signIn" /\ cookieT' = "signIn" /\ target' = u /\ signIn' = "merge"
    /\ UNCHANGED <<phone, folderT, consentT, roundV, shareV, consentV, askV, leaveV, becomeV, bad, videoV>>

SignInRelease == syncT' = Free /\ cookieT' = Free

SignInMerge ==
    /\ signIn = "merge"
    /\ IF acct \in Anon /\ ~signedOut
       THEN IF cookie = acct
            THEN signIn' = "social" /\ UNCHANGED <<acct, signedOut, syncT, cookieT, target, videoV>>
            ELSE IF cookie = None
            THEN signedOut' = TRUE /\ signIn' = "idle" /\ SignInRelease /\ target' = None /\ UNCHANGED acct
            ELSE /\ folderT = Free
                 /\ acct' = cookie /\ signedOut' = FALSE
                 /\ IF cookie \in Anon
                    THEN signIn' = "social" /\ UNCHANGED <<syncT, cookieT, target, videoV>>
                    ELSE signIn' = "idle" /\ SignInRelease /\ target' = None
       ELSE IF acct \in Anon
       THEN signIn' = "idle" /\ SignInRelease /\ target' = None /\ UNCHANGED <<acct, signedOut, videoV>>
       ELSE signIn' = "social" /\ UNCHANGED <<acct, signedOut, syncT, cookieT, target, videoV>>
    /\ UNCHANGED <<cookie, merged, usedAnon, folderT, consentT, roundV, shareV, consentV, askV, leaveV, becomeV, bad, videoV>>

SignInSocial ==
    /\ signIn = "social"
    /\ cookie' = target
    /\ merged' = IF cookie \in Anon THEN merged \cup {<<cookie, target>>} ELSE merged
    /\ IF acct \in Google /\ acct # target
       THEN signIn' = "asking" /\ SignInRelease
       ELSE signIn' = "keep" /\ UNCHANGED <<syncT, cookieT, videoV>>
    /\ UNCHANGED <<acct, signedOut, usedAnon, folderT, consentT, roundV, shareV, consentV, target, askV, leaveV, becomeV, bad, videoV>>

SignInKeep ==
    /\ signIn = "keep" /\ folderT = Free
    /\ acct' = target /\ signedOut' = FALSE
    /\ signIn' = "idle" /\ target' = None /\ SignInRelease
    /\ UNCHANGED <<cookie, merged, usedAnon, folderT, consentT, roundV, shareV, consentV, askV, leaveV, becomeV, bad, videoV>>

Replace ==
    /\ signIn = "asking" /\ Ready /\ signIn' = "clear"
    /\ UNCHANGED <<phone, turns, roundV, shareV, consentV, target, askV, leaveV, becomeV, bad, videoV>>

ReplaceClear ==
    /\ signIn = "clear" /\ folderT = Free
    /\ acct' = Local /\ signedOut' = FALSE /\ signIn' = "adopt"
    /\ UNCHANGED <<cookie, merged, usedAnon, turns, roundV, shareV, consentV, target, askV, leaveV, becomeV, bad, videoV>>

ReplaceAdopt ==
    /\ signIn = "adopt" /\ folderT = Free
    /\ IF acct = Local THEN acct' = target /\ signedOut' = FALSE ELSE UNCHANGED <<acct, signedOut, videoV>>
    /\ signIn' = "idle" /\ target' = None /\ ask' = "idle"
    /\ UNCHANGED <<cookie, merged, usedAnon, turns, roundV, shareV, consentV, aKept, aUser, leaveV, becomeV, bad, videoV>>

KeepTheirs ==
    /\ signIn = "asking" /\ cookieT = Free
    /\ cookie' = None /\ signIn' = "idle" /\ target' = None
    /\ UNCHANGED <<acct, signedOut, merged, usedAnon, turns, roundV, shareV, consentV, askV, leaveV, becomeV, bad, videoV>>

AskStart ==
    /\ ask = "idle" /\ Ready /\ syncT = Free /\ ~SyncQueued /\ cookieT = Free
    /\ syncT' = "ask" /\ cookieT' = "ask"
    /\ aKept' = acct /\ aUser' = cookie /\ ask' = "got"
    /\ UNCHANGED <<phone, folderT, consentT, roundV, shareV, consentV, signInV, leaveV, becomeV, bad, videoV>>

AskGot ==
    /\ ask = "got" /\ folderT = Free
    /\ LET adopted == aUser \in Users /\ aKept \in Anon \cup {Local} /\ aUser # aKept
           now == IF adopted THEN aUser ELSE acct
           wasOut == IF adopted THEN FALSE ELSE signedOut
       IN /\ acct' = now
          /\ signedOut' = CASE aUser = None /\ now # Local -> TRUE
                            [] aUser = now -> FALSE
                            [] OTHER -> wasOut
    /\ syncT' = Free /\ cookieT' = Free /\ ask' = "done"
    /\ UNCHANGED <<cookie, merged, usedAnon, folderT, consentT, roundV, shareV, consentV, signInV, aKept, aUser, leaveV, becomeV, bad, videoV>>

SignOutStart ==
    /\ out = "idle" /\ cookieT = Free /\ acct \in Google /\ ~signedOut
    /\ cookie' = None /\ out' = "mark"
    /\ UNCHANGED <<acct, signedOut, merged, usedAnon, turns, roundV, shareV, consentV, signInV, askV, forget, becomeV, bad, videoV>>

SignOutMark ==
    /\ out = "mark"
    /\ signedOut' = TRUE /\ out' = "idle"
    /\ UNCHANGED <<acct, cookie, merged, usedAnon, turns, roundV, shareV, consentV, signInV, askV, forget, becomeV, bad, videoV>>

SessionEnds ==
    /\ acct \in Users /\ ~signedOut
    /\ signedOut' = TRUE
    /\ UNCHANGED <<acct, cookie, merged, usedAnon, turns, roundV, shareV, consentV, signInV, askV, leaveV, becomeV, bad, videoV>>

ForgetStart ==
    /\ forget = "idle" /\ Ready /\ signIn # "asking" /\ del = "idle" /\ acct # Local /\ cookieT = Free
    /\ cookie' = None /\ forget' = "clear"
    /\ UNCHANGED <<acct, signedOut, merged, usedAnon, turns, roundV, shareV, consentV, signInV, askV, out, becomeV, bad, videoV>>

ForgetClear ==
    /\ forget = "clear" /\ folderT = Free
    /\ acct' = Local /\ signedOut' = FALSE /\ forget' = "idle" /\ ask' = "idle"
    /\ UNCHANGED <<cookie, merged, usedAnon, turns, roundV, shareV, consentV, signInV, aKept, aUser, out, becomeV, bad, videoV>>

StartOver ==
    /\ syncT = Free /\ folderT = Free /\ acct \in Anon /\ signedOut
    /\ acct' = Local /\ signedOut' = FALSE
    /\ UNCHANGED <<cookie, merged, usedAnon, turns, roundV, shareV, consentV, signInV, askV, leaveV, becomeV, bad, videoV>>

HearStart ==
    /\ hear = "idle" /\ Ready /\ acct # Local /\ ~signedOut
    /\ hOwner' = acct /\ hear' = "ask"
    /\ UNCHANGED <<phone, turns, roundV, shareV, consentV, signInV, askV, leaveV, becomeV, hCookie, del, dOwner, dCookie, bad>>

HearAsk ==
    /\ hear = "ask" /\ syncT = Free
    /\ syncT' = "hear" /\ hCookie' = cookie /\ hear' = "keep"
    /\ UNCHANGED <<phone, cookieT, folderT, consentT, roundV, shareV, consentV, signInV, askV, leaveV, becomeV, hOwner, del, dOwner, dCookie, bad>>

HearKeep ==
    /\ hear = "keep"
    /\ IF acct = hOwner /\ hCookie # None THEN Write(hCookie, acct, "hearVideosDeleteOn") ELSE UNCHANGED bad
    /\ syncT' = Free /\ hear' = "idle" /\ hOwner' = None /\ hCookie' = None
    /\ UNCHANGED <<phone, cookieT, folderT, consentT, roundV, shareV, consentV, signInV, askV, leaveV, becomeV, del, dOwner, dCookie>>

DeleteAsk ==
    /\ del = "idle" /\ Ready /\ signIn # "asking"
    /\ dOwner' = acct /\ del' = "send"
    /\ UNCHANGED <<phone, turns, roundV, shareV, consentV, signInV, askV, leaveV, becomeV, hear, hOwner, hCookie, dCookie, bad>>

DeleteSend ==
    /\ del = "send" /\ syncT = Free
    /\ IF ~(acct = dOwner /\ ~signedOut)
       THEN del' = "idle" /\ dOwner' = None /\ UNCHANGED <<syncT, dCookie, bad>>
       ELSE /\ Write(cookie, dOwner, "deleteCloudVideos")
            /\ syncT' = "delete" /\ dCookie' = cookie /\ del' = "forget" /\ UNCHANGED dOwner
    /\ UNCHANGED <<phone, cookieT, folderT, consentT, roundV, shareV, consentV, signInV, askV, leaveV, becomeV, hear, hOwner, hCookie>>

DeleteForget ==
    /\ del = "forget"
    /\ IF dCookie # None /\ acct = dOwner THEN Write(dCookie, acct, "forgetCloudVideos") ELSE UNCHANGED bad
    /\ syncT' = Free /\ del' = "idle" /\ dOwner' = None /\ dCookie' = None
    /\ UNCHANGED <<phone, cookieT, folderT, consentT, roundV, shareV, consentV, signInV, askV, leaveV, becomeV, hear, hOwner, hCookie>>

ArenaRead ==
    /\ Ready /\ ~signedOut /\ signIn \notin {"social", "keep", "asking", "clear", "adopt"}
    /\ IF cookie # None THEN Write(cookie, acct, "keepArenaRuns") ELSE UNCHANGED bad
    /\ UNCHANGED <<phone, turns, roundV, shareV, consentV, signInV, askV, leaveV, becomeV, videoV>>

Crash ==
    /\ syncT' = Free /\ cookieT' = Free /\ folderT' = Free /\ consentT' = Free
    /\ round' = "idle" /\ rOwner' = None /\ rCookie' = None
    /\ share' = "idle" /\ sOwner' = None /\ sCookie' = None
    /\ grant' = "idle" /\ gUser' = None /\ gKind' = "traces" /\ wdraw' = "idle" /\ wOwner' = None
    /\ signIn' = "idle" /\ target' = None
    /\ ask' = "idle" /\ aKept' = None /\ aUser' = None
    /\ out' = "idle" /\ forget' = "idle"
    /\ hear' = "idle" /\ hOwner' = None /\ hCookie' = None
    /\ del' = "idle" /\ dOwner' = None /\ dCookie' = None
    /\ become' = "idle" /\ bUser' = None
    /\ UNCHANGED <<phone, bad>>

Next ==
    \/ BecomeStart \/ BecomeAnonIn \/ BecomeAdopt
    \/ RoundStart \/ RoundWithdraw \/ RoundWithdrawNext \/ RoundSend \/ RoundPull \/ RoundKeep \/ RoundDone
    \/ ShareStart \/ ShareFile \/ ShareUpload
    \/ GrantStart \/ GrantAnon \/ GrantAnonIn \/ GrantAdopt \/ GrantTell
    \/ WithdrawStart \/ WithdrawNext
    \/ \E u \in Google : SignInStart(u)
    \/ SignInMerge \/ SignInSocial \/ SignInKeep
    \/ Replace \/ ReplaceClear \/ ReplaceAdopt \/ KeepTheirs
    \/ AskStart \/ AskGot
    \/ SignOutStart \/ SignOutMark
    \/ SessionEnds
    \/ ForgetStart \/ ForgetClear
    \/ StartOver
    \/ HearStart \/ HearAsk \/ HearKeep
    \/ DeleteAsk \/ DeleteSend \/ DeleteForget
    \/ ArenaRead
    \/ Crash

Spec == Init /\ [][Next]_vars

====
