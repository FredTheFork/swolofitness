#!/usr/bin/env bash
# Run the Android preview inside the reactivecircus/android-emulator-runner
# script hook: install the real debug APK, then let Maestro drive it and collect
# screenshots. Test-only helper; it never runs on a developer workstation.
set -euo pipefail

export PATH="$HOME/.maestro/bin:$PATH"
export MAESTRO_CLI_NO_ANALYTICS=1

APK="apps/android/app/build/outputs/apk/debug/app-debug.apk"
APP_ID="com.swolo.app.debug"
PREVIEW_DIR="${RUNNER_TEMP:-/tmp}/preview-android"
MAESTRO_DIR="${RUNNER_TEMP:-/tmp}/maestro-android"
mkdir -p "$PREVIEW_DIR/screens" "$MAESTRO_DIR"

if [ ! -f "$APK" ]; then
  echo "Debug APK not found at $APK" >&2
  exit 1
fi

echo "== adb devices"
adb devices

echo "== Installing $APK"
adb install -r "$APK"

# Grant runtime permissions the flows do not exercise so system dialogs do not
# cover the screens. Ignore failures for permissions this build does not declare.
adb shell pm grant "$APP_ID" android.permission.POST_NOTIFICATIONS >/dev/null 2>&1 || true
adb shell pm grant "$APP_ID" android.permission.ACCESS_FINE_LOCATION >/dev/null 2>&1 || true
adb shell pm grant "$APP_ID" android.permission.ACCESS_COARSE_LOCATION >/dev/null 2>&1 || true
adb shell settings put global window_animation_scale 0 >/dev/null 2>&1 || true
adb shell settings put global transition_animation_scale 0 >/dev/null 2>&1 || true
adb shell settings put global animator_duration_scale 0 >/dev/null 2>&1 || true

echo "== Maestro version"
maestro --version

set +e
maestro test \
  --test-output-dir="$MAESTRO_DIR" \
  --format junit \
  --output "$PREVIEW_DIR/junit.xml" \
  .maestro/flows/android 2>&1 | tee "$PREVIEW_DIR/maestro-console.log"
status=${PIPESTATUS[0]}
set -e

python3 scripts/mobile-fixture/collect_maestro.py --maestro-dir "$MAESTRO_DIR" --out "$PREVIEW_DIR" || true
python3 scripts/mobile-fixture/report_junit.py "$PREVIEW_DIR/junit.xml" || true

if [ -n "${GITHUB_STEP_SUMMARY:-}" ]; then
  {
    echo "### Android emulator screenshots"
    if [ -d "$PREVIEW_DIR/screens" ]; then
      ls -1 "$PREVIEW_DIR/screens" | sed 's/^/- /' || true
    fi
  } >> "$GITHUB_STEP_SUMMARY"
fi

exit "$status"
