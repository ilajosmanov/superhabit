#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
bash ../../../scripts/check-tlc.sh WorkoutDecision.tla HistoricalSaveAfterDiscard FinishedAsPromised Respond
bash ../../../scripts/check-tlc.sh WorkoutDecision.tla ExitOnWriteFailure FinishedAsPromised WriteFailure
bash ../../../scripts/check-tlc.sh WorkoutDecision.tla WorkoutDecision
