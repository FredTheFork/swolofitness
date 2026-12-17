#!/usr/bin/env python3
"""Fetch the newest completed mobile preview artifact for one workflow.

Used by .github/workflows/mobile-preview.yml with a short-lived GITHUB_TOKEN.
It selects the latest completed run of a workflow on main, downloads that
run's preview artifact when present, and writes metadata for the gallery
builder. If the latest run failed before uploading an artifact, it still writes
metadata so the gallery reports the real failure instead of showing stale
screenshots from an older commit.
"""

from __future__ import annotations

import argparse
import json
import shutil
import subprocess
import sys
from pathlib import Path

RUN_FIELDS = "databaseId,number,headSha,conclusion,createdAt,url,status"


def run_gh(*args: str) -> subprocess.CompletedProcess:
    return subprocess.run(["gh", *args], capture_output=True, text=True)


def write_meta(path: Path, meta: dict) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(meta, indent=2) + "\n", encoding="utf-8")


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--repo", required=True)
    parser.add_argument("--workflow", required=True, help="Workflow file name, e.g. ios.yml")
    parser.add_argument("--artifact", required=True, help="Artifact name, e.g. ios-preview")
    parser.add_argument("--out", required=True, type=Path)
    parser.add_argument("--meta", required=True, type=Path)
    args = parser.parse_args()

    meta = {
        "workflow": args.workflow,
        "artifact": args.artifact,
        "available": False,
        "reason": "No completed preview run was found.",
    }

    listed = run_gh(
        "run",
        "list",
        "--repo",
        args.repo,
        "--workflow",
        args.workflow,
        "--branch",
        "main",
        "--limit",
        "15",
        "--json",
        RUN_FIELDS,
    )
    if listed.returncode != 0:
        meta["reason"] = "Could not list workflow runs: " + (listed.stderr or listed.stdout or "gh failed").strip()
        write_meta(args.meta, meta)
        print(f"{args.workflow}: {meta['reason']}")
        return 0

    try:
        runs = json.loads(listed.stdout or "[]")
    except json.JSONDecodeError as exc:
        meta["reason"] = f"Could not parse workflow run list: {exc}"
        write_meta(args.meta, meta)
        print(f"{args.workflow}: {meta['reason']}")
        return 0

    completed = [run for run in runs if run.get("status") == "completed"]
    if not completed:
        meta["reason"] = "The workflow has not completed a run on main yet."
        write_meta(args.meta, meta)
        print(f"{args.workflow}: {meta['reason']}")
        return 0

    run = completed[0]
    meta.update(
        {
            "run_id": run.get("databaseId"),
            "run_number": run.get("number"),
            "run_url": run.get("url"),
            "head_sha": run.get("headSha"),
            "conclusion": run.get("conclusion"),
            "created_at": run.get("createdAt"),
        }
    )
    run_label = f"#{run.get('number', run.get('databaseId'))}"
    meta["reason"] = (
        f"The latest workflow run ({run_label}) finished with "
        f"\"{run.get('conclusion') or 'unknown'}\" before uploading a preview artifact."
    )

    artifacts_proc = run_gh(
        "api",
        f"repos/{args.repo}/actions/runs/{run.get('databaseId')}/artifacts",
    )
    artifact = None
    if artifacts_proc.returncode == 0:
        try:
            artifacts = json.loads(artifacts_proc.stdout or "{}").get("artifacts", [])
            artifact = next(
                (
                    item
                    for item in artifacts
                    if item.get("name") == args.artifact and not item.get("expired")
                ),
                None,
            )
        except json.JSONDecodeError:
            artifact = None

    if artifact is None:
        meta["reason"] = (
            f"The latest workflow run ({run_label}) finished with "
            f"\"{run.get('conclusion') or 'unknown'}\" and has no {args.artifact} artifact."
        )
        write_meta(args.meta, meta)
        print(f"{args.workflow}: {meta['reason']}")
        return 0

    if args.out.exists():
        shutil.rmtree(args.out)
    args.out.mkdir(parents=True, exist_ok=True)
    download = run_gh(
        "run",
        "download",
        str(run.get("databaseId")),
        "--repo",
        args.repo,
        "--name",
        args.artifact,
        "--dir",
        str(args.out),
    )
    if download.returncode != 0:
        meta["reason"] = "Artifact download failed: " + (download.stderr or download.stdout or "gh failed").strip()
        write_meta(args.meta, meta)
        print(f"{args.workflow}: {meta['reason']}")
        return 0

    meta["available"] = True
    meta["reason"] = None
    write_meta(args.meta, meta)
    screenshots = len(list((args.out / "screens").glob("*.png"))) if (args.out / "screens").exists() else 0
    print(
        f"{args.workflow}: run {run_label} ({run.get('conclusion')}), "
        f"{screenshots} screenshot(s) downloaded from {args.artifact}"
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
