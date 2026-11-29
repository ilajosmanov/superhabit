----------------------------- MODULE MultipartVideos -----------------------------
EXTENDS Naturals, FiniteSets

CONSTANTS CheckCutoff, CheckGeneration, RequirePublication, RetireLegacyWriter
Attempts == 1..2
Legacy == 3
Keys == Attempts \cup {Legacy}
OpenUpload == {"issued", "sending", "part"}

VARIABLES owner, enabled, generation, issuedGeneration, upload, files, observed,
          cutoff, kept, job, legacyWrites, staleGeneration, unpublishedAck

vars == <<owner, enabled, generation, issuedGeneration, upload, files, observed,
          cutoff, kept, job, legacyWrites, staleGeneration, unpublishedAck>>

Init ==
  /\ owner = "original"
  /\ enabled = TRUE
  /\ generation = 0
  /\ issuedGeneration = [k \in Attempts |-> 0]
  /\ upload = [k \in Attempts |-> "unused"]
  /\ kept = 0
  /\ files \in {{}, {Legacy}}
  /\ observed = {}
  /\ cutoff = 0
  /\ job = <<"idle", 0>>
  /\ legacyWrites = 1
  /\ staleGeneration = FALSE
  /\ unpublishedAck = FALSE

Issue(k) ==
  /\ owner = "original" /\ enabled
  /\ k > cutoff /\ upload[k] = "unused"
  /\ \A already \in Attempts : upload[already] = "unused" \/ already < k
  /\ upload' = [upload EXCEPT ![k] = "issued"]
  /\ issuedGeneration' = [issuedGeneration EXCEPT ![k] = generation]
  /\ UNCHANGED <<owner, enabled, generation, files, observed, cutoff, kept, job,
                 legacyWrites, staleGeneration, unpublishedAck>>

StartPut(k) ==
  /\ upload[k] = "issued"
  /\ upload' = [upload EXCEPT ![k] = "sending"]
  /\ UNCHANGED <<owner, enabled, generation, issuedGeneration, files, observed, cutoff,
                 kept, job, legacyWrites, staleGeneration, unpublishedAck>>

FinishPut(k) ==
  /\ upload[k] = "sending"
  /\ upload' = [upload EXCEPT ![k] = "part"]
  /\ UNCHANGED <<owner, enabled, generation, issuedGeneration, files, observed, cutoff,
                 kept, job, legacyWrites, staleGeneration, unpublishedAck>>

Complete(k) ==
  /\ upload[k] = "part"
  /\ upload' = [upload EXCEPT ![k] = "closed"]
  /\ files' = files \cup {k}
  /\ UNCHANGED <<owner, enabled, generation, issuedGeneration, observed, cutoff, kept,
                 job, legacyWrites, staleGeneration, unpublishedAck>>

ReadForConfirm(k) ==
  /\ owner = "original" /\ enabled
  /\ k \in files /\ k \notin observed
  /\ k > cutoff /\ issuedGeneration[k] = generation
  /\ (kept = Legacy \/ k > kept)
  /\ \A other \in Attempts :
        (other > k /\ issuedGeneration[other] = generation) =>
          other \notin files /\ upload[other] \notin OpenUpload
  /\ observed' = observed \cup {k}
  /\ UNCHANGED <<owner, enabled, generation, issuedGeneration, upload, files, cutoff,
                 kept, job, legacyWrites, staleGeneration, unpublishedAck>>

Publish(k) ==
  /\ owner = "original" /\ enabled /\ k \in observed
  /\ ~CheckGeneration \/ issuedGeneration[k] = generation
  /\ ~CheckCutoff \/ k > cutoff
  /\ (kept = Legacy \/ kept <= k)
  /\ kept' = k
  /\ observed' = observed \ {k}
  /\ staleGeneration' = (staleGeneration \/ (issuedGeneration[k] # generation))
  /\ UNCHANGED <<owner, enabled, generation, issuedGeneration, upload, files, cutoff,
                 job, legacyWrites, unpublishedAck>>

DropVideos ==
  /\ owner = "original" /\ generation = 0
  /\ generation' = 1 /\ enabled' = FALSE /\ kept' = 0
  /\ UNCHANGED <<owner, issuedGeneration, upload, files, observed, cutoff, job,
                 legacyWrites, staleGeneration, unpublishedAck>>

EnableBackup ==
  /\ owner = "original" /\ ~enabled
  /\ enabled' = TRUE
  /\ UNCHANGED <<owner, generation, issuedGeneration, upload, files, observed, cutoff,
                 kept, job, legacyWrites, staleGeneration, unpublishedAck>>

MergeAccount ==
  /\ owner = "original"
  /\ owner' = "merged"
  /\ UNCHANGED <<enabled, generation, issuedGeneration, upload, files, observed, cutoff,
                 kept, job, legacyWrites, staleGeneration, unpublishedAck>>

DeleteAccount ==
  /\ owner # "gone"
  /\ owner' = "gone" /\ kept' = 0
  /\ UNCHANGED <<enabled, generation, issuedGeneration, upload, files, observed, cutoff,
                 job, legacyWrites, staleGeneration, unpublishedAck>>

AdvanceCutoff ==
  /\ cutoff < 2 /\ cutoff' = cutoff + 1
  /\ UNCHANGED <<owner, enabled, generation, issuedGeneration, upload, files, observed,
                 kept, job, legacyWrites, staleGeneration, unpublishedAck>>

Retired(k) ==
  IF k = Legacy THEN TRUE
  ELSE k <= cutoff \/ owner # "original" \/ issuedGeneration[k] # generation

InspectObject(k) ==
  /\ job = <<"idle", 0>> /\ k # kept /\ k \in files /\ Retired(k)
  /\ job' = <<"delete", k>>
  /\ UNCHANGED <<owner, enabled, generation, issuedGeneration, upload, files, observed,
                 cutoff, kept, legacyWrites, staleGeneration, unpublishedAck>>

DeleteObject(k) ==
  /\ job = <<"delete", k>>
  /\ files' = files \ {k} /\ job' = <<"idle", 0>>
  /\ UNCHANGED <<owner, enabled, generation, issuedGeneration, upload, observed, cutoff,
                 kept, legacyWrites, staleGeneration, unpublishedAck>>

InspectUpload(k) ==
  /\ job = <<"idle", 0>> /\ k # kept /\ upload[k] \in OpenUpload /\ Retired(k)
  /\ job' = <<"abort", k>>
  /\ UNCHANGED <<owner, enabled, generation, issuedGeneration, upload, files, observed,
                 cutoff, kept, legacyWrites, staleGeneration, unpublishedAck>>

AbortUpload(k) ==
  /\ job = <<"abort", k>>
  /\ upload' = IF upload[k] \in OpenUpload THEN [upload EXCEPT ![k] = "aborted"] ELSE upload
  /\ job' = <<"idle", 0>>
  /\ UNCHANGED <<owner, enabled, generation, issuedGeneration, files, observed, cutoff,
                 kept, legacyWrites, staleGeneration, unpublishedAck>>

SweepStops ==
  /\ job # <<"idle", 0>>
  /\ job' = <<"idle", 0>>
  /\ UNCHANGED <<owner, enabled, generation, issuedGeneration, upload, files, observed,
                 cutoff, kept, legacyWrites, staleGeneration, unpublishedAck>>

LegacyPutLandsLate ==
  /\ kept # Legacy /\ Legacy \notin files /\ legacyWrites > 0
  /\ files' = files \cup {Legacy} /\ legacyWrites' = legacyWrites - 1
  /\ UNCHANGED <<owner, enabled, generation, issuedGeneration, upload, observed, cutoff,
                 kept, job, staleGeneration, unpublishedAck>>

AckRetired(k) ==
  /\ ~RequirePublication
  /\ owner = "original" /\ enabled
  /\ kept \in Attempts /\ kept < k /\ k <= cutoff
  /\ upload[k] = "closed" /\ k \notin files
  /\ unpublishedAck' = TRUE
  /\ UNCHANGED <<owner, enabled, generation, issuedGeneration, upload, files, observed,
                 cutoff, kept, job, legacyWrites, staleGeneration>>

PublishLegacy ==
  /\ ~RetireLegacyWriter
  /\ owner = "original" /\ enabled /\ Legacy \in files
  /\ kept \in Attempts
  /\ kept' = Legacy
  /\ UNCHANGED <<owner, enabled, generation, issuedGeneration, upload, files, observed,
                 cutoff, job, legacyWrites, staleGeneration, unpublishedAck>>

Next ==
  \/ DropVideos \/ EnableBackup \/ MergeAccount \/ DeleteAccount \/ AdvanceCutoff
  \/ SweepStops \/ LegacyPutLandsLate \/ PublishLegacy
  \/ \E k \in Attempts :
      Issue(k) \/ StartPut(k) \/ FinishPut(k) \/ Complete(k) \/ ReadForConfirm(k)
      \/ Publish(k) \/ InspectUpload(k) \/ AbortUpload(k) \/ AckRetired(k)
  \/ \E k \in Keys : InspectObject(k) \/ DeleteObject(k)

Spec == Init /\ [][Next]_vars

FairSpec ==
  /\ Spec
  /\ WF_vars(AdvanceCutoff)
  /\ SF_vars((\E k \in Keys : InspectObject(k)) \/ (\E k \in Attempts : InspectUpload(k)))
  /\ SF_vars((\E k \in Keys : DeleteObject(k)) \/ (\E k \in Attempts : AbortUpload(k)))

PublishedExists == kept = 0 \/ kept \in files
NoStaleGeneration == ~staleGeneration
NoUnpublishedAck == ~unpublishedAck
NoLegacyPublication == kept # Legacy

Absent(k) == k \notin files /\ (IF k = Legacy THEN TRUE ELSE upload[k] \notin OpenUpload)
EventuallyReclaimed == \A k \in Keys : (Retired(k) /\ k # kept /\ ~Absent(k)) ~> Absent(k)

=============================================================================
