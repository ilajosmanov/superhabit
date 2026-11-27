#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
bash ../../../scripts/check-tlc.sh CoachRetries.tla HistoricalLostReply SameAsk Retry
bash ../../../scripts/check-tlc.sh CoachRetries.tla CoachRetries
