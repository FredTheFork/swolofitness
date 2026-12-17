#!/usr/bin/env python3
"""Print Markdown release notes for the rolling mobile-preview-latest release."""

from __future__ import annotations

import json
import sys
from pathlib import Path


def main() -> int:
    if len(sys.argv) < 2:
        print("usage: release_notes.py <preview-data.json>", file=sys.stderr)
        return 2
    data = json.loads(Path(sys.argv[1]).read_text(encoding="utf-8"))
    lines = [
        "Combined iOS and Android screenshot gallery for SWOLO, built from the real native apps on GitHub-hosted runners.",
        "",
        f"- Build commit: `{data.get('commit', 'unknown')}`",
        f"- Generated: {data.get('generated_at', 'unknown')}",
        f"- Gallery URL (when GitHub Pages is enabled): {data.get('gallery_url', '')}",
        "",
        "## Open the preview offline",
        "",
        "Download `mobile-preview.zip`, unzip it, and open `index.html` in any browser. The page embeds its data, so it works from a local file with no server.",
        "",
        "## Latest runs",
        "",
        "| Platform | Captured | Status | Workflow run |",
        "| --- | --- | --- | --- |",
    ]
    for key in ("ios", "android"):
        platform = data.get("platforms", {}).get(key, {})
        run = platform.get("run_url") or "n/a"
        lines.append(
            f"| {platform.get('label', key)} | {platform.get('captured', 0)}/{platform.get('expected', 0)} | "
            f"{platform.get('status', 'untested')} | {run} |"
        )
    lines += [
        "",
        "Screenshots and JUnit reports are also uploaded as short-lived workflow artifacts: `ios-preview` and `android-preview` (7 days).",
        "",
        "## Test data only",
        "",
        "- iOS runs the real Debug simulator build against a test-only local fixture server started inside the macOS runner.",
        "- Android runs the real Debug build with TEST MODE sample data; the release build cannot enter TEST MODE.",
        "- No production credentials, real accounts or personal data are included.",
        "",
        "## One-time GitHub Pages setting",
        "",
        "If the gallery URL is not live yet, open the repository's **Settings → Pages → Build and deployment**, set **Source** to **GitHub Actions**, and re-run the `mobile-preview` workflow. No other setup is needed.",
        "",
    ]
    print("\n".join(lines))
    return 0


if __name__ == "__main__":
    sys.exit(main())
