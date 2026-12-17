#!/usr/bin/env python3
"""Print GitHub Actions annotations for failed Maestro JUnit test cases.

Test-only helper for the iOS and Android preview workflows. It never changes
the JUnit file or the outcome of the Maestro run.
"""

from __future__ import annotations

import sys
import xml.etree.ElementTree as ET
from pathlib import Path


def escape(message: str) -> str:
    return (
        message.replace("%", "%25")
        .replace("\r", "%0D")
        .replace("\n", "%20")
    )


def main() -> int:
    if len(sys.argv) < 2:
        print("usage: report_junit.py <junit.xml>", file=sys.stderr)
        return 2
    path = Path(sys.argv[1])
    if not path.exists():
        print(f"::warning title=Maestro::No JUnit report was written at {path}")
        return 0
    try:
        root = ET.parse(path).getroot()
    except ET.ParseError as exc:
        print(f"::warning title=Maestro::Could not parse JUnit report: {exc}")
        return 0

    annotations = 0
    for case in root.iter("testcase"):
        problems = list(case.findall("failure")) + list(case.findall("error"))
        for problem in problems:
            raw = (problem.get("message") or problem.text or "flow failed").strip()
            message = escape(" ".join(raw.split())[:500])
            name = (case.get("name") or "flow").strip().replace("%", "%25")
            print(f"::error title=Maestro {name}::{message}")
            annotations += 1

    cases = list(root.iter("testcase"))
    print(f"Maestro JUnit: {len(cases)} test case(s), {annotations} problem(s)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
