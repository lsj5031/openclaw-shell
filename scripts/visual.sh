#!/usr/bin/env bash
# The README's screenshots, taken by the app itself on fixed demo data.
#
#   scripts/visual.sh             # the whole set
#   scripts/visual.sh running     # one flow (a file name in test/.visual)
#
# It starts the scripted demo window (`nsh run tests/VisualConsoleFixture.tsx
# --target windows`) on port 8797, waits until it is up, then drives that window
# with `nsh test test/.visual/<flow>.test.tsx --attach=8797`, one file per flow.
# `04-first-run.png` is the card of a window with no saved profile, so it runs
# in a window of its own (`tests/VisualSetupFixture.tsx`, port 8798): the setup
# picture must not come from a gateway change.
# The fixed ports keep other apps' development sessions from taking the steps.
# Every picture is a full-window capture at 1440 x 900 points, 2880 x 1800
# pixels at this machine's 2x scale. A failed run puts the previous pictures
# back, so docs/screenshots never holds half a set.
set -euo pipefail
cd "$(dirname "$0")/.."

DARK_FLOWS=(console running settings)
SETUP_FLOWS=(setup)
if [ $# -gt 0 ]; then
  DARK_FLOWS=()
  SETUP_FLOWS=()
  for flow in "$@"; do
    case "$flow" in
      setup) SETUP_FLOWS+=("$flow") ;;
      *) DARK_FLOWS+=("$flow") ;;
    esac
  done
fi

OUT=docs/screenshots
# A session of its own: other apps' development sessions must not steal the steps.
DARK_PORT=8797
SETUP_PORT=8798
TEMP_ROOT="${TEMP:-${TMPDIR:-/tmp}}/openclaw-shell-visual"
rm -rf "$TEMP_ROOT"
mkdir -p "$TEMP_ROOT/backup"

# The picture each flow writes.
name_of() {
  case "$1" in
    console) echo 01-console.png ;;
    running) echo 02-running-session.png ;;
    settings) echo 03-settings.png ;;
    setup) echo 04-first-run.png ;;
  esac
}

for flow in "${DARK_FLOWS[@]}" "${SETUP_FLOWS[@]}"; do
  name=$(name_of "$flow")
  if [ -f "$OUT/$name" ]; then cp "$OUT/$name" "$TEMP_ROOT/backup/"; fi
done

restore() {
  for file in "$TEMP_ROOT/backup"/*.png; do
    [ -e "$file" ] || continue
    cp "$file" "$OUT/"
  done
}

START=$(date +%s)
WINDOW_PID=""

stop_window() {
  [ -n "$WINDOW_PID" ] || return 0
  kill "$WINDOW_PID" 2>/dev/null || true
  wait "$WINDOW_PID" 2>/dev/null || true
  WINDOW_PID=""
}
trap stop_window EXIT

# Starts one demo window and waits for it to show itself.
start_window() { # entry, port, log
  nsh run "$1" --target windows --port "$2" -v >"$3" 2>&1 &
  WINDOW_PID=$!
  # A first run builds the Rust crate and the development host: allow for that.
  for _ in $(seq 1 900); do
    if grep -q "\[visual\] window ready" "$3" 2>/dev/null; then return 0; fi
    if ! kill -0 "$WINDOW_PID" 2>/dev/null; then
      echo "[visual] the window did not start; see $3" >&2
      exit 1
    fi
    sleep 1
  done
  echo "[visual] the window did not become ready; see $3" >&2
  exit 1
}

run_flows() { # port, then the flows
  local port=$1
  shift
  for flow in "$@"; do
    echo "[visual] $flow"
    if ! nsh test "test/.visual/$flow.test.tsx" --attach="$port"; then
      restore
      echo "[visual] $flow failed; the previous pictures are back in $OUT" >&2
      exit 1
    fi
  done
}

if [ "${#DARK_FLOWS[@]}" -gt 0 ]; then
  PORT="$DARK_PORT"
  echo "[visual] starting the demo window (the first run also builds it)"
  start_window tests/VisualConsoleFixture.tsx "$PORT" "$TEMP_ROOT/dark.log"
  run_flows "$PORT" "${DARK_FLOWS[@]}"
  stop_window
fi

if [ "${#SETUP_FLOWS[@]}" -gt 0 ]; then
  PORT="$SETUP_PORT"
  echo "[visual] starting a window with no saved profile"
  # A clean machine's first run: no companion profile under %APPDATA% either.
  APPDATA="$TEMP_ROOT/empty-appdata"
  export APPDATA
  mkdir -p "$APPDATA"
  start_window tests/VisualSetupFixture.tsx "$PORT" "$TEMP_ROOT/setup.log"
  run_flows "$PORT" "${SETUP_FLOWS[@]}"
  stop_window
fi

echo "[visual] $(( $(date +%s) - START )) s for $(( ${#DARK_FLOWS[@]} + ${#SETUP_FLOWS[@]} )) flows"
