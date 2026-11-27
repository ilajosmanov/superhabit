#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
if [ "$#" -eq 0 ]; then set -- HistoricalGrant AccountWrites; fi
for cfg in "$@"; do
  if [ "$cfg" = HistoricalGrant ]; then
    bash ../../../scripts/check-tlc.sh AccountWrites.tla "$cfg" NoCrossAccountWrite 'by |-> "grant"'
  else
    bash ../../../scripts/check-tlc.sh AccountWrites.tla "$cfg"
  fi
done
