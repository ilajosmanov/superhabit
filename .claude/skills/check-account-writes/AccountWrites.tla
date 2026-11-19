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
    grant, gUser,
    signIn, target,
    ask, aKept, aUser,
    out, forget,
    bad

phone == <<acct, signedOut, cookie, merged, usedAnon>>
turns == <<syncT, cookieT, folderT, consentT>>
roundV == <<round, rOwner, rCookie>>
shareV == <<share, sOwner, sCookie>>
grantV == <<grant, gUser>>
signInV == <<signIn, target>>
askV == <<ask, aKept, aUser>>
leaveV == <<out, forget>>
vars == <<phone, turns, roundV, shareV, grantV, signInV, askV, leaveV, bad>>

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

Init ==
    /\ acct = Local /\ signedOut = FALSE /\ cookie = None
    /\ merged = {} /\ usedAnon = {}
    /\ syncT = Free /\ cookieT = Free /\ folderT = Free /\ consentT = Free
    /\ round = "idle" /\ rOwner = None /\ rCookie = None
    /\ share = "idle" /\ sOwner = None /\ sCookie = None
    /\ grant = "idle" /\ gUser = None
    /\ signIn = "idle" /\ target = None
    /\ ask = "idle" /\ aKept = None /\ aUser = None
    /\ out = "idle" /\ forget = "idle"
    /\ bad = {}

RoundStart ==
    /\ round = "idle" /\ syncT = Free /\ Ready
    /\ acct # Local /\ ~signedOut
    /\ syncT' = "round" /\ round' = "withdraw"
    /\ UNCHANGED <<phone, cookieT, folderT, consentT, rOwner, rCookie, shareV, grantV, signInV, askV, leaveV, bad>>

RoundWithdraw ==
    /\ round = "withdraw" /\ consentT = Free
    /\ IF acct # Local /\ ~signedOut THEN Write(cookie, acct, "tellWithdrawal") ELSE UNCHANGED bad
    /\ round' = "send"
    /\ UNCHANGED <<phone, turns, rOwner, rCookie, shareV, grantV, signInV, askV, leaveV>>

RoundSend ==
    /\ round = "send"
    /\ Write(cookie, acct, "sendAll")
    /\ round' \in {"send", "pull", "done"}
    /\ UNCHANGED <<phone, turns, rOwner, rCookie, shareV, grantV, signInV, askV, leaveV>>

RoundPull ==
    /\ round = "pull"
    /\ rOwner' = acct /\ rCookie' = cookie /\ round' = "keep"
    /\ UNCHANGED <<phone, turns, shareV, grantV, signInV, askV, leaveV, bad>>

RoundKeep ==
    /\ round = "keep"
    /\ IF acct = rOwner /\ rCookie # None THEN Write(rCookie, acct, "keepPage") ELSE UNCHANGED bad
    /\ round' \in {"pull", "done"}
    /\ UNCHANGED <<phone, turns, rOwner, rCookie, shareV, grantV, signInV, askV, leaveV>>

RoundDone ==
    /\ round = "done"
    /\ syncT' = Free /\ round' = "idle" /\ rOwner' = None /\ rCookie' = None
    /\ UNCHANGED <<phone, cookieT, folderT, consentT, shareV, grantV, signInV, askV, leaveV, bad>>

ShareStart ==
    /\ share = "idle" /\ Ready /\ acct # Local /\ ~signedOut
    /\ sOwner' = acct /\ share' = "file"
    /\ UNCHANGED <<phone, turns, roundV, sCookie, grantV, signInV, askV, leaveV, bad>>

ShareFile ==
    /\ share = "file" /\ syncT = Free
    /\ syncT' = "share" /\ sCookie' = cookie /\ share' = "upload"
    /\ UNCHANGED <<phone, cookieT, folderT, consentT, roundV, sOwner, grantV, signInV, askV, leaveV, bad>>

ShareUpload ==
    /\ share = "upload"
    /\ IF acct = sOwner /\ ~signedOut THEN Write(sCookie, acct, "shareTraces") ELSE UNCHANGED bad
    /\ syncT' = Free /\ share' \in {"file", "idle"} /\ sCookie' = None
    /\ UNCHANGED <<phone, cookieT, folderT, consentT, roundV, sOwner, grantV, signInV, askV, leaveV>>

GrantStart ==
    /\ grant = "idle" /\ Ready /\ consentT = Free
    /\ consentT' = "grant" /\ grant' = "anon"
    /\ UNCHANGED <<phone, syncT, cookieT, folderT, roundV, shareV, gUser, signInV, askV, leaveV, bad>>

Checked(sOut) ==
    IF sOut
    THEN grant' = "idle" /\ consentT' = Free
    ELSE grant' = "tell" /\ UNCHANGED consentT

GrantAnon ==
    /\ grant = "anon" /\ cookieT = Free
    /\ IF acct # Local
       THEN Checked(signedOut) /\ UNCHANGED <<cookieT, gUser>>
       ELSE /\ cookieT' = "grant" /\ UNCHANGED consentT
            /\ IF cookie \in Users
               THEN gUser' = cookie /\ grant' = "adopt"
               ELSE grant' = "anonIn" /\ UNCHANGED gUser
    /\ UNCHANGED <<phone, syncT, folderT, roundV, shareV, signInV, askV, leaveV, bad>>

GrantAnonIn ==
    /\ grant = "anonIn"
    /\ \E x \in Anon \ usedAnon :
        /\ cookie' = x /\ usedAnon' = usedAnon \cup {x} /\ gUser' = x
    /\ grant' = "adopt"
    /\ UNCHANGED <<acct, signedOut, merged, turns, roundV, shareV, signInV, askV, leaveV, bad>>

GrantAdopt ==
    /\ grant = "adopt" /\ folderT = Free
    /\ IF acct = Local
       THEN acct' = gUser /\ signedOut' = FALSE /\ Checked(FALSE)
       ELSE UNCHANGED <<acct, signedOut>> /\ Checked(signedOut)
    /\ cookieT' = Free
    /\ UNCHANGED <<cookie, merged, usedAnon, syncT, folderT, roundV, shareV, gUser, signInV, askV, leaveV, bad>>

GrantTell ==
    /\ grant = "tell"
    /\ IF GrantRechecks /\ signedOut THEN UNCHANGED bad ELSE Write(cookie, acct, "grant")
    /\ grant' = "idle" /\ consentT' = Free /\ gUser' = None
    /\ UNCHANGED <<phone, syncT, cookieT, folderT, roundV, shareV, signInV, askV, leaveV>>

Withdraw ==
    /\ Ready /\ consentT = Free /\ acct # Local /\ ~signedOut
    /\ Write(cookie, acct, "withdraw")
    /\ UNCHANGED <<phone, turns, roundV, shareV, grantV, signInV, askV, leaveV>>

SignInStart(u) ==
    /\ signIn = "idle" /\ Ready /\ syncT = Free /\ cookieT = Free
    /\ (acct \in Anon \cup {Local} \/ signedOut)
    /\ syncT' = "signIn" /\ cookieT' = "signIn" /\ target' = u /\ signIn' = "merge"
    /\ UNCHANGED <<phone, folderT, consentT, roundV, shareV, grantV, askV, leaveV, bad>>

SignInRelease == syncT' = Free /\ cookieT' = Free

SignInMerge ==
    /\ signIn = "merge"
    /\ IF acct \in Anon /\ ~signedOut
       THEN IF cookie = acct
            THEN signIn' = "social" /\ UNCHANGED <<acct, signedOut, syncT, cookieT, target>>
            ELSE IF cookie = None
            THEN signedOut' = TRUE /\ signIn' = "idle" /\ SignInRelease /\ target' = None /\ UNCHANGED acct
            ELSE /\ folderT = Free
                 /\ acct' = cookie /\ signedOut' = FALSE
                 /\ IF cookie \in Anon
                    THEN signIn' = "social" /\ UNCHANGED <<syncT, cookieT, target>>
                    ELSE signIn' = "idle" /\ SignInRelease /\ target' = None
       ELSE IF acct \in Anon
       THEN signIn' = "idle" /\ SignInRelease /\ target' = None /\ UNCHANGED <<acct, signedOut>>
       ELSE signIn' = "social" /\ UNCHANGED <<acct, signedOut, syncT, cookieT, target>>
    /\ UNCHANGED <<cookie, merged, usedAnon, folderT, consentT, roundV, shareV, grantV, askV, leaveV, bad>>

SignInSocial ==
    /\ signIn = "social"
    /\ cookie' = target
    /\ merged' = IF cookie \in Anon THEN merged \cup {<<cookie, target>>} ELSE merged
    /\ IF acct \in Google /\ acct # target
       THEN signIn' = "asking" /\ SignInRelease
       ELSE signIn' = "keep" /\ UNCHANGED <<syncT, cookieT>>
    /\ UNCHANGED <<acct, signedOut, usedAnon, folderT, consentT, roundV, shareV, grantV, target, askV, leaveV, bad>>

SignInKeep ==
    /\ signIn = "keep" /\ folderT = Free
    /\ acct' = target /\ signedOut' = FALSE
    /\ signIn' = "idle" /\ target' = None /\ SignInRelease
    /\ UNCHANGED <<cookie, merged, usedAnon, folderT, consentT, roundV, shareV, grantV, askV, leaveV, bad>>

Replace ==
    /\ signIn = "asking" /\ Ready /\ signIn' = "clear"
    /\ UNCHANGED <<phone, turns, roundV, shareV, grantV, target, askV, leaveV, bad>>

ReplaceClear ==
    /\ signIn = "clear" /\ folderT = Free
    /\ acct' = Local /\ signedOut' = FALSE /\ signIn' = "adopt"
    /\ UNCHANGED <<cookie, merged, usedAnon, turns, roundV, shareV, grantV, target, askV, leaveV, bad>>

ReplaceAdopt ==
    /\ signIn = "adopt" /\ folderT = Free
    /\ IF acct = Local THEN acct' = target /\ signedOut' = FALSE ELSE UNCHANGED <<acct, signedOut>>
    /\ signIn' = "idle" /\ target' = None /\ ask' = "idle"
    /\ UNCHANGED <<cookie, merged, usedAnon, turns, roundV, shareV, grantV, aKept, aUser, leaveV, bad>>

KeepTheirs ==
    /\ signIn = "asking" /\ cookieT = Free
    /\ cookie' = None /\ signIn' = "idle" /\ target' = None
    /\ UNCHANGED <<acct, signedOut, merged, usedAnon, turns, roundV, shareV, grantV, askV, leaveV, bad>>

AskStart ==
    /\ ask = "idle" /\ Ready /\ syncT = Free /\ cookieT = Free
    /\ syncT' = "ask" /\ cookieT' = "ask"
    /\ aKept' = acct /\ aUser' = cookie /\ ask' = "got"
    /\ UNCHANGED <<phone, folderT, consentT, roundV, shareV, grantV, signInV, leaveV, bad>>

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
    /\ UNCHANGED <<cookie, merged, usedAnon, folderT, consentT, roundV, shareV, grantV, signInV, aKept, aUser, leaveV, bad>>

SignOutStart ==
    /\ out = "idle" /\ cookieT = Free /\ acct \in Google /\ ~signedOut
    /\ cookie' = None /\ out' = "mark"
    /\ UNCHANGED <<acct, signedOut, merged, usedAnon, turns, roundV, shareV, grantV, signInV, askV, forget, bad>>

SignOutMark ==
    /\ out = "mark"
    /\ signedOut' = TRUE /\ out' = "idle"
    /\ UNCHANGED <<acct, cookie, merged, usedAnon, turns, roundV, shareV, grantV, signInV, askV, forget, bad>>

SessionEnds ==
    /\ acct \in Users /\ ~signedOut
    /\ signedOut' = TRUE
    /\ UNCHANGED <<acct, cookie, merged, usedAnon, turns, roundV, shareV, grantV, signInV, askV, leaveV, bad>>

ForgetStart ==
    /\ forget = "idle" /\ Ready /\ signIn # "asking" /\ acct # Local /\ cookieT = Free
    /\ cookie' = None /\ forget' = "clear"
    /\ UNCHANGED <<acct, signedOut, merged, usedAnon, turns, roundV, shareV, grantV, signInV, askV, out, bad>>

ForgetClear ==
    /\ forget = "clear" /\ folderT = Free
    /\ acct' = Local /\ signedOut' = FALSE /\ forget' = "idle" /\ ask' = "idle"
    /\ UNCHANGED <<cookie, merged, usedAnon, turns, roundV, shareV, grantV, signInV, aKept, aUser, out, bad>>

StartOver ==
    /\ syncT = Free /\ folderT = Free /\ acct \in Anon /\ signedOut
    /\ acct' = Local /\ signedOut' = FALSE
    /\ UNCHANGED <<cookie, merged, usedAnon, turns, roundV, shareV, grantV, signInV, askV, leaveV, bad>>

Crash ==
    /\ syncT' = Free /\ cookieT' = Free /\ folderT' = Free /\ consentT' = Free
    /\ round' = "idle" /\ rOwner' = None /\ rCookie' = None
    /\ share' = "idle" /\ sOwner' = None /\ sCookie' = None
    /\ grant' = "idle" /\ gUser' = None
    /\ signIn' = "idle" /\ target' = None
    /\ ask' = "idle" /\ aKept' = None /\ aUser' = None
    /\ out' = "idle" /\ forget' = "idle"
    /\ UNCHANGED <<phone, bad>>

Next ==
    \/ RoundStart \/ RoundWithdraw \/ RoundSend \/ RoundPull \/ RoundKeep \/ RoundDone
    \/ ShareStart \/ ShareFile \/ ShareUpload
    \/ GrantStart \/ GrantAnon \/ GrantAnonIn \/ GrantAdopt \/ GrantTell
    \/ Withdraw
    \/ \E u \in Google : SignInStart(u)
    \/ SignInMerge \/ SignInSocial \/ SignInKeep
    \/ Replace \/ ReplaceClear \/ ReplaceAdopt \/ KeepTheirs
    \/ AskStart \/ AskGot
    \/ SignOutStart \/ SignOutMark
    \/ SessionEnds
    \/ ForgetStart \/ ForgetClear
    \/ StartOver
    \/ Crash

Spec == Init /\ [][Next]_vars

====
