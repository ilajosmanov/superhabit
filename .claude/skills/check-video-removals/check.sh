#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
bash ../../../scripts/check-tlc.sh VideoRemovals.tla HistoricalRowsFirst Recoverable LegacyDeleteFails
bash ../../../scripts/check-tlc.sh VideoRemovals.tla AckByKey Recoverable AcknowledgeRemoval
bash ../../../scripts/check-tlc.sh VideoRemovals.tla VideoRemovals
bash ../../../scripts/check-tlc.sh VideoUploadKeys.tla HistoricalUploadedTakeSurvives UploadedTakeSurvives DeleteObject
bash ../../../scripts/check-tlc.sh VideoUploadKeys.tla HistoricalConfirmedTakeSurvives ConfirmedTakeSurvives ReadHead
bash ../../../scripts/check-tlc.sh VideoUploadKeys.tla WithoutReservationCheck NoRetiredConfirmation RetirePending
bash ../../../scripts/check-tlc.sh VideoUploadKeys.tla VideoUploadKeys
