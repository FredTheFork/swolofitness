# Mobile preview fixtures (test-only)

These scripts exist only so the GitHub Actions preview workflows can open the
real native apps without a production backend. They are not imported by the
apps, the backend or any release build.

| File | Used by | Purpose |
| --- | --- | --- |
| `fake_api_server.py` | `ios.yml` | Deterministic local HTTP API on `localhost:3000` for the Debug simulator build. Synthetic data only. |
| `collect_maestro.py` | `ios.yml`, `android.yml` | Copies Maestro `takeScreenshot` PNGs into `screens/<name>.png` and keeps the newest log. |
| `report_junit.py` | `ios.yml`, `android.yml` | Prints GitHub annotations for failed Maestro test cases. |
| `run-android-preview.sh` | `android.yml` | Installs the debug APK in the emulator and runs the Android Maestro flows. |
| `fetch_preview_artifact.py` | `mobile-preview.yml` | Downloads the newest completed preview artifact for one platform and records run metadata. |
| `release_notes.py` | `mobile-preview.yml` | Builds Markdown notes for the rolling `mobile-preview-latest` release. |
| `preview_summary.py` | `mobile-preview.yml` | Writes the workflow step summary with links, statuses and the Pages setup note. |

The Android flows use the existing debug-only `DemoMode` / TEST MODE sample
data. The iOS flows use the local fixture server because the simulator build
calls its configured Debug API base URL (`http://localhost:3000`).

## Run locally?

You do not need to. The workflows run everything on temporary GitHub-hosted
runners. Running the fixture server locally needs only Python 3:

```bash
python3 scripts/mobile-fixture/fake_api_server.py --port 3000
curl http://127.0.0.1:3000/__fixture/health
```

Any request the fixture does not recognise returns a `404` problem document and
logs `UNMATCHED <METHOD> <path>`. The iOS workflow turns those lines into
warning annotations so a missing endpoint is visible in the run log.
