#!/usr/bin/env bash
set -euo pipefail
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
model=$1
cfg=$2
invariant=${3:-}
evidence=${4:-}
script_dir=$(cd "$(dirname "$0")" && pwd)
cd "$(dirname "$model")"
module=$(basename "$model" .tla)
echo "== $cfg"
status=0
java -XX:+UseParallelGC -cp "$JAR" tlc2.TLC -workers auto -cleanup -metadir "$work/states" \
  -config "$cfg.cfg" "$module" >"$work/output" 2>&1 || status=$?
python3 -I "$script_dir/tlc-trace.py" <"$work/output"
if [ -z "$invariant" ]; then
  if [ "$status" -eq 0 ] && grep -Fq 'Model checking completed. No error' "$work/output"; then
    exit 0
  fi
elif [ "$status" -eq 12 ] &&
  grep -Fq "Invariant $invariant is violated." "$work/output" &&
  grep -Fq "$evidence" "$work/output"; then
  exit 0
fi
cat "$work/output" >&2
exit 1
