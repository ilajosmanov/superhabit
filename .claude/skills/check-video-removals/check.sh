#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
bash ../../../scripts/check-tlc.sh VideoRemovals.tla HistoricalRowsFirst Recoverable LegacyDeleteFails
bash ../../../scripts/check-tlc.sh VideoRemovals.tla AckByKey Recoverable AcknowledgeRemoval
bash ../../../scripts/check-tlc.sh VideoRemovals.tla VideoRemovals
bash ../../../scripts/check-tlc.sh MultipartVideos.tla WithoutCutoff PublishedExists Publish
bash ../../../scripts/check-tlc.sh MultipartVideos.tla WithoutGeneration NoStaleGeneration Publish
bash ../../../scripts/check-tlc.sh MultipartVideos.tla AckRetired NoUnpublishedAck AckRetired
bash ../../../scripts/check-tlc.sh MultipartVideos.tla OldWriter NoLegacyPublication PublishLegacy
bash ../../../scripts/check-tlc.sh MultipartVideos.tla MultipartVideos
