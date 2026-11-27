#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
JAR=${XDG_CACHE_HOME:-$HOME/.cache}/tla/tla2tools-1.7.4.jar
SHA=936a262061c914694dfd669a543be24573c45d5aa0ff20a8b96b23d01e050e88
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
if [ ! -f "$JAR" ]; then
  mkdir -p "$(dirname "$JAR")"
  curl -fsSL -o "$work/tla2tools.jar" https://github.com/tlaplus/tlaplus/releases/download/v1.7.4/tla2tools.jar
  printf '%s  %s\n' "$SHA" "$work/tla2tools.jar" | sha256sum -c --quiet
  mv "$work/tla2tools.jar" "$JAR"
fi
printf '%s  %s\n' "$SHA" "$JAR" | sha256sum -c --quiet
if [ "$#" -eq 0 ]; then set -- HistoricalGrant AccountWrites; fi
for cfg in "$@"; do
  echo "== $cfg"
  status=0
  java -XX:+UseParallelGC -cp "$JAR" tlc2.TLC -workers auto -cleanup -metadir "$work/$cfg" \
    -config "$cfg.cfg" AccountWrites >"$work/$cfg.out" 2>&1 || status=$?
  python3 -I trace.py <"$work/$cfg.out"
  if [ "$cfg" = HistoricalGrant ]; then
    if [ "$status" -eq 12 ] &&
      grep -q 'Invariant NoCrossAccountWrite is violated' "$work/$cfg.out" &&
      grep -q 'by |-> "grant"' "$work/$cfg.out"; then
      continue
    fi
  elif [ "$status" -eq 0 ] && grep -q 'Model checking completed. No error' "$work/$cfg.out"; then
    continue
  fi
  cat "$work/$cfg.out" >&2
  exit 1
done
