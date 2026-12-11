#!/usr/bin/env bash
# The README's screenshots, taken by the app itself on fixed demo data.
#
#   scripts/visual.sh             # the whole set
#   scripts/visual.sh running     # one flow (a file name in test/.visual)
#
# It starts the scripted demo window (`nsh run tests/VisualConsoleFixture.tsx
# --target windows`), waits until it is up, then drives that window with
# `nsh test test/.visual/<flow>.test.tsx --attach`, one file per flow. Every
# picture is a full-window capture at 1440 x 900 points, 2880 x 1800 pixels at
# this machine's 2x scale: the size of the existing README images. A failed run
# puts the previous pictures back, so docs/screenshots never holds half a set.
set -euo pipefail
cd "$(dirname "$0")/.."

FLOWS=(chat running settings setup)
if [ $# -gt 0 ]; then FLOWS=("$@"); fi

OUT=docs/screenshots
NAMES=(chat.png running-session.png settings.png first-run.png)
TEMP_ROOT="${TEMP:-${TMPDIR:-/tmp}}/openclaw-shell-visual"
rm -rf "$TEMP_ROOT"
mkdir -p "$TEMP_ROOT/backup"
for name in "${NAMES[@]}"; do
  if [ -f "$OUT/$name.png" ]; then cp "$OUT/$name.png" "$TEMP_ROOT/backup/"; fi
done

restore() {
  for file in "$TEMP_ROOT/backup"/*.png; do
    [ -e "$file" ] || continue
    cp "$file" "$OUT/"
  done
}

START=$(date +%s)
LOG="$TEMP_ROOT/run.log"

echo "[visual] starting the demo window (the first run also builds it)"
nsh run tests/VisualConsoleFixture.tsx --target windows -v >"$LOG" 2>&1 &
RUN_PID=$!
trap 'kill $RUN_PID 2>/dev/null || true' EXIT

READY=""
# A first run builds the Rust crate and the development host: allow for that.
for _ in $(seq 1 900); do
  if grep -q "\[visual\] window ready" "$LOG" 2>/dev/null; then READY=1; break; fi
  if ! kill -0 "$RUN_PID" 2>/dev/null; then
    echo "[visual] the window did not start; see $LOG" >&2
    exit 1
  fi
  sleep 1
done
if [ -z "$READY" ]; then
  echo "[visual] the window did not become ready; see $LOG" >&2
  exit 1
fi

for flow in "${FLOWS[@]}"; do
  echo "[visual] $flow"
  if ! nsh test "test/.visual/$flow.test.tsx" --attach; then
    restore
    echo "[visual] $flow failed; the previous pictures are back in $OUT" >&2
    exit 1
  fi
done

echo "[visual] $(( $(date +%s) - START )) s for ${#FLOWS[@]} flows"
