#!/usr/bin/env bash
set -uo pipefail
cd "$(dirname "$0")"
JAR=$HOME/.cache/tla/tla2tools-1.7.4.jar
SHA=936a262061c914694dfd669a543be24573c45d5aa0ff20a8b96b23d01e050e88
if [ ! -f "$JAR" ]; then
  mkdir -p "$(dirname "$JAR")"
  curl -fsSL -o "$JAR" https://github.com/tlaplus/tlaplus/releases/download/v1.7.4/tla2tools.jar || exit 2
fi
echo "$SHA  $JAR" | sha256sum -c --quiet || exit 2
work=$(mktemp -d)
status=0
for cfg in ${@:-AccountWrites Fixed}; do
  echo "== $cfg"
  java -XX:+UseParallelGC -cp "$JAR" tlc2.TLC -workers auto -cleanup -metadir "$work/$cfg" \
    -config "$cfg.cfg" AccountWrites >"$work/$cfg.out" 2>&1
  python3 -I ../../../scripts/tlc-trace.py <"$work/$cfg.out"
  grep -q "Model checking completed. No error" "$work/$cfg.out" || status=1
done
rm -rf "$work"
exit $status
