#!/usr/bin/env python3
"""Write the Markdown workflow summary for mobile-preview.yml."""

from __future__ import annotations

import argparse
import json
from pathlib import Path


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--data", required=True, type=Path)
    parser.add_argument("--gallery-url", default="")
    parser.add_argument("--pages-enabled", default="")
    parser.add_argument("--release-url", default="")
    args = parser.parse_args()

    print("## SWOLO mobile preview")
    print()

    if not args.data.exists():
        print("The gallery was not built in this run. Check the earlier step logs.")
        return 0

    try:
        data = json.loads(args.data.read_text(encoding="utf-8"))
    except json.JSONDecodeError as exc:
        print(f"The preview manifest could not be read: {exc}")
        return 0

    print(f"Build commit: `{data.get('commit', 'unknown')}` · generated {data.get('generated_at', 'unknown')}")
    print()
    for key in ("ios", "android"):
        platform = data.get("platforms", {}).get(key, {})
        run_number = platform.get("run_number") or platform.get("run_id")
        if platform.get("run_url") and run_number:
            run = f"[run #{run_number}]({platform.get('run_url')})"
        elif run_number:
            run = f"run #{run_number}"
        else:
            run = "no completed run"
        print(
            f"- **{platform.get('label', key)}**: {platform.get('captured', 0)}/{platform.get('expected', 0)} screens captured, "
            f"status `{platform.get('status', 'untested')}`, {run}"
        )
        if platform.get("reason"):
            print(f"  - {platform.get('reason')}")
    print()

    if args.pages_enabled == "true" and args.gallery_url:
        print(f"Gallery (GitHub Pages): {args.gallery_url}")
    else:
        print("GitHub Pages is not enabled for this repository yet, so the gallery was not deployed.")
        print()
        print("**One-time setup:** open the repository's **Settings → Pages → Build and deployment**, set **Source** to **GitHub Actions**, then re-run the `mobile-preview` workflow (Actions → mobile-preview → Run workflow).")
        print()
        print("Until then, use either:")
        print("- the `mobile-preview-gallery` artifact from this workflow run (7 days), or")
        if args.release_url:
            print(f"- the rolling public release zip: {args.release_url} (download `mobile-preview.zip`, unzip it and open `index.html`).")
    print()
    print("The gallery contains synthetic test data only. See the run artifacts `ios-preview` and `android-preview` for screenshots, JUnit reports, Maestro logs and the fixture log.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
