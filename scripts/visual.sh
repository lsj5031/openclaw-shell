#!/usr/bin/env bash
# The README's screenshots, taken by the app itself on fixed demo data.
#
#   scripts/visual.sh             # the whole set
#   scripts/visual.sh running     # one flow (a file name in test/.visual)
#
# It starts the scripted demo window (`nsh run tests/VisualConsoleFixture.tsx
# --target windows`) on port 8797, waits until it is up, then drives that window
# with `nsh test test/.visual/<flow>.test.tsx --attach=8797`, one file per flow.
# It repeats every flow against the light window (`tests/VisualConsoleLight.tsx`,
# port 8799): the fixture pins the scheme before it mounts, so the light picture
# is the app's own light tokens and not a filter over the dark one.
#
# `04-first-run.png` is the card of a window with no saved profile, so it runs
# in a window of its own (`tests/VisualSetupFixture.tsx`, port 8798; the light
# one is `tests/VisualSetupLight.tsx`, port 8800): the setup picture must not
# come from a gateway change.
#
# Every flow writes two pictures: the README's 1440 x 900 points and the app's
# narrow 760 x 520. A failed run puts the previous pictures back, so
# docs/screenshots never holds half a set.
set -euo pipefail
cd "$(dirname "$0")/.."

DARK_FLOWS=(console running settings session rich-content search-empty sidebar-collapsed composer-draft hover-send search-match show-more sort-oldest hover-row focus-ring message-copy-hover tooltip-status settings-hover settings-focus tooltip-info image image-viewer image-viewer-hover approval column-edges setup-change setup-filled setup-plaintext setup-error setup-hover setup-busy)
SETUP_FLOWS=(setup)
SWITCH_FLOWS=(switch-states)
if [ $# -gt 0 ]; then
  DARK_FLOWS=()
  SETUP_FLOWS=()
  SWITCH_FLOWS=()
  for flow in "$@"; do
    case "$flow" in
      setup) SETUP_FLOWS+=("$flow") ;;
      switch-states) SWITCH_FLOWS+=("$flow") ;;
      *) DARK_FLOWS+=("$flow") ;;
    esac
  done
fi

OUT=docs/screenshots
# A session of its own: other apps' development sessions must not steal the steps.
DARK_PORT=8797
LIGHT_PORT=8799
SETUP_PORT=8798
SETUP_LIGHT_PORT=8800
SWITCH_PORT=8801
SWITCH_LIGHT_PORT=8802
TEMP_ROOT="${TEMP:-${TMPDIR:-/tmp}}/openclaw-shell-visual"
rm -rf "$TEMP_ROOT"
mkdir -p "$TEMP_ROOT/backup"

# Keyboard focus states (the row, status and settings rings) need the demo window to be the
# foreground window: Windows sends Tab traversal only to the active window. The helper
# activates it by its window title just before those flows, so a run started from a
# background terminal still captures them.
FOCUS_PS1_WIN="$(cygpath -w "$(pwd)/scripts/focus-window.ps1" 2>/dev/null || echo "scripts/focus-window.ps1")"
keyboard_flow() {
  case "$1" in
    focus-ring|tooltip-status|settings-focus|tooltip-info) return 0 ;;
    *) return 1 ;;
  esac
}

# Keep the whole previous set, not only the README's four names.
for file in "$OUT"/*.png; do
  [ -e "$file" ] || continue
  cp "$file" "$TEMP_ROOT/backup/"
done
rm -f "$OUT"/*.png

restore() {
  rm -f "$OUT"/*.png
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

run_flows() { # port, scheme, then the flows
  local port=$1
  local scheme=$2
  shift 2
  for flow in "$@"; do
    echo "[visual] $flow ($scheme)"
    local attempts=1
    if keyboard_flow "$flow"; then attempts=4; fi
    local ok=0
    local attempt
    for attempt in $(seq 1 "$attempts"); do
      local hold_pid=""
      if keyboard_flow "$flow"; then
        # Hold the demo window in front while the flow runs; the flow waits for focus
        # before its keys and fails if it never gets it, so the attempt can be retried.
        command -v powershell.exe >/dev/null 2>&1 && \
          powershell.exe -NoProfile -ExecutionPolicy Bypass -File "$FOCUS_PS1_WIN" -HoldMs 20000 >/dev/null 2>&1 &
        hold_pid=$!
      fi
      if VISUAL_SCHEME="$scheme" nsh test "test/.visual/$flow.test.tsx" --attach="$port"; then ok=1; fi
      if [ -n "$hold_pid" ]; then kill "$hold_pid" 2>/dev/null || true; wait "$hold_pid" 2>/dev/null || true; fi
      if [ "$ok" -eq 1 ]; then break; fi
      echo "[visual] $flow ($scheme) attempt $attempt did not get keyboard focus; retrying"
      sleep 1
    done
    if [ "$ok" -ne 1 ]; then
      restore
      echo "[visual] $flow failed; the previous pictures are back in $OUT" >&2
      exit 1
    fi
  done
}

if [ "${#DARK_FLOWS[@]}" -gt 0 ]; then
  echo "[visual] starting the dark demo window (the first run also builds it)"
  start_window tests/VisualConsoleFixture.tsx "$DARK_PORT" "$TEMP_ROOT/dark.log"
  run_flows "$DARK_PORT" dark "${DARK_FLOWS[@]}"
  stop_window

  echo "[visual] starting the light demo window"
  start_window tests/VisualConsoleLight.tsx "$LIGHT_PORT" "$TEMP_ROOT/light.log"
  run_flows "$LIGHT_PORT" light "${DARK_FLOWS[@]}"
  stop_window
fi

if [ "${#SETUP_FLOWS[@]}" -gt 0 ]; then
  # A clean machine's first run: no companion profile under %APPDATA% either.
  APPDATA="$TEMP_ROOT/empty-appdata"
  export APPDATA
  mkdir -p "$APPDATA"

  echo "[visual] starting a dark window with no saved profile"
  start_window tests/VisualSetupFixture.tsx "$SETUP_PORT" "$TEMP_ROOT/setup.log"
  run_flows "$SETUP_PORT" dark "${SETUP_FLOWS[@]}"
  stop_window

  echo "[visual] starting a light window with no saved profile"
  start_window tests/VisualSetupLight.tsx "$SETUP_LIGHT_PORT" "$TEMP_ROOT/setup-light.log"
  run_flows "$SETUP_LIGHT_PORT" light "${SETUP_FLOWS[@]}"
  stop_window
fi

if [ "${#SWITCH_FLOWS[@]}" -gt 0 ]; then
  echo "[visual] starting the dark switch window"
  start_window tests/VisualSwitchesFixture.tsx "$SWITCH_PORT" "$TEMP_ROOT/switches.log"
  run_flows "$SWITCH_PORT" dark "${SWITCH_FLOWS[@]}"
  stop_window

  echo "[visual] starting the light switch window"
  start_window tests/VisualSwitchesLight.tsx "$SWITCH_LIGHT_PORT" "$TEMP_ROOT/switches-light.log"
  run_flows "$SWITCH_LIGHT_PORT" light "${SWITCH_FLOWS[@]}"
  stop_window
fi

echo "[visual] $(( $(date +%s) - START )) s for $(( (${#DARK_FLOWS[@]} + ${#SETUP_FLOWS[@]} + ${#SWITCH_FLOWS[@]}) * 2 )) flow runs"
