#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
bash ../../../scripts/check-tlc.sh SyncBudget.tla HistoricalPullBlocked PullNotDropped OverBudget
bash ../../../scripts/check-tlc.sh SyncBudget.tla HistoricalRepeatedUpload NoRepeatedRefusal OverBudget
bash ../../../scripts/check-tlc.sh SyncBudget.tla SyncBudget
