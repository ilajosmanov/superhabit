#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
bash ../../../scripts/check-tlc.sh VideoRemovals.tla HistoricalRowsFirst Recoverable LegacyDeleteFails
bash ../../../scripts/check-tlc.sh VideoRemovals.tla AckByKey Recoverable AcknowledgeRemoval
bash ../../../scripts/check-tlc.sh VideoRemovals.tla VideoRemovals
