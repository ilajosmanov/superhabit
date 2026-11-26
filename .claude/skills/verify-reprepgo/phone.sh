#!/usr/bin/env bash
set -euo pipefail

SERIAL=${SERIAL:-RFGL349HSXR}
PKG=${PKG:-app.reprepgo.dev}
OUT=${OUT:-$HOME/.cache/reprepgo-verify/$(date +%F)}
mkdir -p "$OUT"

a() { adb -s "$SERIAL" "$@"; }
front() { a shell dumpsys activity activities | grep -m1 topResumedActivity || true; }
PICKER=com.android.credentialmanager
guard() {
  if ! front | grep -qE " ($PKG|$PICKER)/"; then
    echo "refusing: $PKG is not in front ($(front | xargs))" >&2
    exit 3
  fi
}
dump() {
  local tree
  tree=$(a exec-out sh -c 'rm -f /sdcard/verify-ui.xml; uiautomator dump /sdcard/verify-ui.xml >/dev/null 2>&1; cat /sdcard/verify-ui.xml 2>/dev/null')
  [ -n "$tree" ] || { echo "uiautomator could not dump: the screen never went idle (a playing video?)" >&2; return 5; }
  printf '%s' "$tree"
}
center() {
  python3 -I -c '
import re, sys, xml.etree.ElementTree as ET
want = sys.argv[1]
for n in ET.fromstring(sys.stdin.read()).iter("node"):
    if want in (n.get("text"), n.get("content-desc")):
        x1, y1, x2, y2 = map(int, re.findall(r"\d+", n.get("bounds")))
        print((x1 + x2) // 2, (y1 + y2) // 2)
        sys.exit(0)
sys.exit(1)
' "$1"
}

case "${1:-}" in
  doctor)
    a get-state
    a shell dumpsys package "$PKG" | grep -m1 versionName || { echo "$PKG not installed" >&2; exit 2; }
    echo "front: $(front | xargs)"
    echo "metro: $(curl -s --max-time 2 localhost:8081/status || echo down)"
    echo "reverse: $(a reverse --list | grep 8081 || echo none)"
    echo "debug_http_host: $(a shell run-as "$PKG" cat "shared_prefs/${PKG}_preferences.xml" 2>/dev/null | grep -o 'debug_http_host">[^<]*' || echo unset)"
    pid=$(ss -ltnpH 'sport = :8081' | grep -o 'pid=[0-9]*' | head -1 | cut -d= -f2 || true)
    [ -n "$pid" ] && echo "metro pid $pid checkout: $(readlink /proc/"$pid"/cwd) server: $(tr '\0' '\n' </proc/"$pid"/environ 2>/dev/null | grep EXPO_PUBLIC_SERVER_URL || echo 'default (staging)')"
    ;;
  open)
    a shell am start -W -a android.intent.action.VIEW -d "'reprepgo://${2:-}'" "$PKG" >/dev/null
    sleep 1
    guard
    ;;
  shot)
    guard
    a exec-out screencap -p >"$OUT/$2.png"
    echo "$OUT/$2.png"
    ;;
  ui)
    guard
    dump >"$OUT/$2.xml"
    python3 -I -c '
import sys, xml.etree.ElementTree as ET
for n in ET.parse(sys.argv[1]).iter("node"):
    t = n.get("text") or n.get("content-desc")
    if t: print(repr(t), n.get("bounds"))
' "$OUT/$2.xml"
    ;;
  tap|hold)
    guard
    tree=$(dump)
    xy=$(center "$2" <<<"$tree") || { echo "no node with text or description '$2'" >&2; exit 4; }
    if [ "$1" = tap ]; then a shell input tap $xy; else a shell input swipe $xy $xy "${3:-1200}"; fi
    sleep "${WAIT:-1}"
    ;;
  at)
    guard
    if [ -n "${4:-}" ]; then a shell input swipe "$2" "$3" "$2" "$3" "$4"; else a shell input tap "$2" "$3"; fi
    sleep "${WAIT:-1}"
    ;;
  drag)
    guard
    tree=$(dump)
    read -r x y < <(center "$2" <<<"$tree") || { echo "no node with text or description '$2'" >&2; exit 4; }
    a shell input swipe "$x" "$y" "$x" $((y + ${3:-1200})) 300
    sleep "${WAIT:-1}"
    ;;
  db)
    guard
    dir="$OUT/db-${2:-$(date +%H%M%S)}"
    mkdir -p "$dir"
    for f in reprepgo.db reprepgo.db-wal reprepgo.db-shm; do
      a exec-out run-as "$PKG" cat "files/SQLite/$f" >"$dir/$f" 2>/dev/null || rm -f "$dir/$f"
    done
    echo "$dir/reprepgo.db"
    ;;
  reload)
    node -e "const ws=new WebSocket('ws://localhost:8081/message');ws.onopen=()=>{ws.send(JSON.stringify({version:2,method:'reload'}));setTimeout(()=>process.exit(0),500)}"
    ;;
  *)
    echo "usage: phone.sh doctor | open <path> | shot <name> | ui <name> | tap <text> | hold <text> [ms] | at <x> <y> [ms] | drag <text> [dy] | db [name] | reload" >&2
    exit 64
    ;;
esac
