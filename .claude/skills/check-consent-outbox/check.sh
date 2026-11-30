#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
bash ../../../scripts/check-tlc.sh ConsentOutbox.tla HistoricalCrossAccount NoCrossAccountGrant GoogleOffersReplace
bash ../../../scripts/check-tlc.sh ConsentOutbox.tla HistoricalLostOnLink AnswerSurvivesLink GoogleLinks
bash ../../../scripts/check-tlc.sh ConsentOutbox.tla ConsentOutbox
