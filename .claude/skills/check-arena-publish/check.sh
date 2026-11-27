#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
bash ../../../scripts/check-tlc.sh ArenaPublish.tla HistoricalEmptyArena NoEmptyWaitingArena LeaveLast
bash ../../../scripts/check-tlc.sh ArenaPublish.tla HistoricalPublishRetry StakedOnce WritePublish
bash ../../../scripts/check-tlc.sh ArenaPublish.tla ArenaPublish
