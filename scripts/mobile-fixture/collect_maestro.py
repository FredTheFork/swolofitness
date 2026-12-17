#!/usr/bin/env python3
"""Collect Maestro takeScreenshot PNGs and reports into one preview folder.

Maestro writes screenshots under
  <test-output-dir>/<session>/<flow>/takeScreenshot/<name>.png
This helper flattens them to <out>/screens/<name>.png so the gallery builder
can map them to screen IDs without caring about Maestro's session folder names.
Test-only utility for the mobile preview workflows.
"""

from __future__ import annotations

import argparse
import shutil
import sys
from pathlib import Path


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--maestro-dir", required=True, type=Path)
    parser.add_argument("--out", required=True, type=Path)
    args = parser.parse_args()

    out = args.out
    screens = out / "screens"
    screens.mkdir(parents=True, exist_ok=True)
    args.maestro_dir.mkdir(parents=True, exist_ok=True)

    copied = []
    for png in sorted(args.maestro_dir.rglob("takeScreenshot/*.png")):
        # Maestro nests screenshots under a session and flow folder. The screen
        # ID is the takeScreenshot argument, so flatten to that file name.
        name = png.name.replace(" ", "-")
        target = screens / name
        shutil.copy2(png, target)
        copied.append(target.name)

    # Keep the most recent session log for failure diagnosis when present,
    # and keep every flow's log under logs/ so a failed flow is not hidden by
    # a later flow's log.
    logs = sorted(args.maestro_dir.rglob("maestro.log"), key=lambda path: path.stat().st_mtime, reverse=True)
    if logs:
        shutil.copy2(logs[0], out / "maestro.log")
        log_dir = out / "logs"
        log_dir.mkdir(parents=True, exist_ok=True)
        for log in logs:
            flow = log.parent.name or "flow"
            target = log_dir / f"{flow}.log"
            suffix = 2
            while target.exists():
                target = log_dir / f"{flow}-{suffix}.log"
                suffix += 1
            shutil.copy2(log, target)

    # Copy any JUnit/HTML style reports Maestro wrote if the workflow did not
    # already place them at the top level.
    for report in sorted(args.maestro_dir.rglob("*.xml")):
        target = out / report.name
        if not target.exists():
            shutil.copy2(report, target)

    print(f"Collected {len(copied)} screenshot(s) into {screens}")
    for name in copied:
        print(f"  - {name}")
    if not copied:
        print("No takeScreenshot PNGs were found. Check the Maestro console log.", file=sys.stderr)
    return 0


if __name__ == "__main__":
    sys.exit(main())
