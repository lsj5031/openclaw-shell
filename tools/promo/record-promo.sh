#!/usr/bin/env bash
# Records and composes the OpenClaw Shell promo video on a Windows desktop.
#
#   bash tools/promo/record-promo.sh            # record one take and build docs/media/openclaw-shell-promo.*
#   bash tools/promo/record-promo.sh --record   # record only, print the temp folder and keep it
#
# The footage is the real app window: `tests/VisualConsoleFixture.tsx` (the same
# scripted demo gateway the README screenshots use) runs in a real NSH window and
# `test/.visual/promo.test.tsx` drives it through the main workflows. ffmpeg
# records the full 1920 x 1080 screen with gdigrab at 30 fps while the window is
# topmost and fills the screen; the window is surrounded by captions, a title card
# and an end card only in the compose step.
#
# Needs: nsh 0.10.0, ffmpeg/ffprobe with libx264 and (for the WebM) libvpx-vp9,
# Python with Pillow and numpy, and the Windows desktop this repo's visual
# screenshots are taken on. Close any other OpenClaw Shell window first.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
cd "$ROOT"

NSH="${NSH:-nsh}"
if ! command -v "$NSH" >/dev/null 2>&1; then
  NSH="/c/Users/lsj50/AppData/Local/nsh/bin/nsh"
fi
command -v "$NSH" >/dev/null 2>&1 || { echo "[promo] nsh not found" >&2; exit 1; }
ffmpeg -hide_banner -version >/dev/null
ffprobe -hide_banner -version >/dev/null
python -c "import PIL, numpy" >/dev/null

RECORD_ONLY=false
if [ "${1:-}" = "--record" ]; then RECORD_ONLY=true; fi

TMP="$(mktemp -d "${TMP:-/tmp}/openclaw-shell-promo.XXXXXXXX")"
RAW="$TMP/promo-raw.mkv"
EVENTS="$TMP/events.json"
FIXTURE_LOG="$TMP/fixture.log"
OUT_DIR="$ROOT/docs/media"
PORT="${PROMO_PORT:-8797}"
DURATION="${PROMO_SECONDS:-52}"
PS1="$(cygpath -w "$ROOT/tools/promo/place-window.ps1")"
FIXTURE_PID=""
FF_PID=""

restore_window() {
  powershell.exe -NoProfile -ExecutionPolicy Bypass -File "$PS1" -Restore >/dev/null 2>&1 || true
}

cleanup() {
  restore_window
  if [ -n "$FF_PID" ]; then kill "$FF_PID" 2>/dev/null || true; fi
  if [ -n "$FIXTURE_PID" ]; then
    kill "$FIXTURE_PID" 2>/dev/null || true
    wait "$FIXTURE_PID" 2>/dev/null || true
  fi
  if $RECORD_ONLY; then
    echo "[promo] temp folder kept: $TMP"
  elif [ "${KEEP_TMP:-0}" = "1" ]; then
    echo "[promo] temp folder kept: $TMP"
  else
    rm -rf "$TMP"
  fi
}
trap cleanup EXIT

if powershell.exe -NoProfile -ExecutionPolicy Bypass -File "$PS1" -Probe >/dev/null 2>&1; then
  echo "[promo] an OpenClaw Shell window is already open; close it before recording" >&2
  exit 1
fi

echo "[promo] starting the demo window on port $PORT"
"$NSH" run tests/VisualConsoleFixture.tsx --target windows --port "$PORT" -v >"$FIXTURE_LOG" 2>&1 &
FIXTURE_PID=$!
ready=false
for _ in $(seq 1 300); do
  if grep -q "\[visual\] window ready" "$FIXTURE_LOG" 2>/dev/null; then ready=true; break; fi
  if ! kill -0 "$FIXTURE_PID" 2>/dev/null; then
    echo "[promo] the demo window exited early; see $FIXTURE_LOG" >&2
    tail -20 "$FIXTURE_LOG" >&2 || true
    exit 1
  fi
  sleep 1
done
if ! $ready; then
  echo "[promo] the demo window did not become ready" >&2
  tail -20 "$FIXTURE_LOG" >&2 || true
  exit 1
fi

echo "[promo] placing the window on the full screen, topmost"
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "$PS1" | tee "$TMP/window.txt"

FF_START_MS="$(python -c 'import time; print(int(time.time() * 1000))')"
echo "[promo] recording ${DURATION}s at 1920x1080, 30 fps"
ffmpeg -y -v error -f gdigrab -framerate 30 -draw_mouse 0 \
  -offset_x 0 -offset_y 0 -video_size 1920x1080 -i desktop -t "$DURATION" \
  -c:v libx264 -preset ultrafast -crf 8 -pix_fmt yuv420p -an "$RAW" &
FF_PID=$!
sleep 0.9

echo "[promo] driving the app through test/.visual/promo.test.tsx"
python tools/promo/run_flow_timed.py --events "$EVENTS" --ff-start-ms "$FF_START_MS" -- \
  "$NSH" test test/.visual/promo.test.tsx --attach="$PORT"
FLOW_RC=$?
if [ "$FLOW_RC" -ne 0 ]; then
  echo "[promo] the scene flow failed with code $FLOW_RC" >&2
  exit "$FLOW_RC"
fi
if ! python -c "import json,sys; d=json.load(open(sys.argv[1])); sys.exit(0 if 'done' in d['beats'] else 1)" "$EVENTS"; then
  echo "[promo] the take ended before the last beat; raise PROMO_SECONDS" >&2
  exit 1
fi

echo "[promo] waiting for the recorder to finish"
wait "$FF_PID" || true
FF_PID=""
restore_window

if $RECORD_ONLY; then
  echo "[promo] raw take: $RAW"
  echo "[promo] beats: $EVENTS"
  exit 0
fi

echo "[promo] composing"
mkdir -p "$OUT_DIR"
python tools/promo/compose_promo.py --raw "$RAW" --events "$EVENTS" --out-dir "$OUT_DIR"
echo "[promo] done: $OUT_DIR"
ls -l "$OUT_DIR"/openclaw-shell-promo.*
