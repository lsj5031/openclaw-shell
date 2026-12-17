#!/usr/bin/env python3
"""Run a command and stamp each `[promo] beat <name>` line with its time in ms.

record-promo.sh runs `nsh test test/.visual/promo.test.tsx --attach=8797` through
this script while ffmpeg records. Every beat line the flow prints is stamped with
the wall clock relative to the ffmpeg start, and the beats are written to a JSON
file the compose script reads. All output is passed through unchanged.
"""
from __future__ import annotations

import argparse
import json
import subprocess
import sys
import time


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--events", required=True)
    parser.add_argument("--ff-start-ms", type=int, required=True)
    parser.add_argument("command", nargs=argparse.REMAINDER)
    args = parser.parse_args()

    command = args.command
    if command and command[0] == "--":
        command = command[1:]
    if not command:
        parser.error("a command is required after --")

    beats: dict[str, int] = {}
    process = subprocess.Popen(
        command,
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
        text=True,
        encoding="utf-8",
        errors="replace",
        bufsize=1,
    )
    assert process.stdout is not None
    for raw_line in process.stdout:
        line = raw_line.rstrip("\r\n")
        now_ms = int(time.time() * 1000) - args.ff_start_ms
        print(line, flush=True)
        marker = "[promo] beat "
        if marker in line:
            name = line.split(marker, 1)[1].strip()
            beats[name] = now_ms

    code = process.wait()
    with open(args.events, "w", encoding="utf-8") as handle:
        json.dump({"ffStartMs": args.ff_start_ms, "beats": beats}, handle, indent=1)
    return code


if __name__ == "__main__":
    sys.exit(main())
