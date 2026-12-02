#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
bash ../../../scripts/check-tlc.sh ConsentRetries.tla HistoricalReplay LatestAnswerStands Apply
bash ../../../scripts/check-tlc.sh ConsentRetries.tla ConsentRetries
