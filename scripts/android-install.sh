#!/usr/bin/env bash
# Installs the release APK from scripts/android-build.sh on a USB-connected Android phone, keeping its data (adb install -r).
# Usage: npm run android:install [-- <device serial>]          Guide: docs/MULTI-PLATFORM-BUILD-GUIDE.md (section 6)
set -euo pipefail
cd "$(dirname "$0")/.."

apk="$PWD/android/app/build/outputs/apk/release/app-release.apk"
[[ -f "$apk" ]] || { echo "✖ No APK at $apk. Build it first: npm run build:apk" >&2; exit 1; }

adb="$(command -v adb || true)"
[[ -n "$adb" ]] || adb="${ANDROID_HOME:-$HOME/Library/Android/sdk}/platform-tools/adb"
[[ -x "$adb" ]] || { echo "✖ adb not found. Install Android Studio (SDK Platform-Tools) or set ANDROID_HOME." >&2; exit 1; }

serial="${1:-}"
devices=()
while read -r s state; do
  [[ "$state" == device ]] && devices+=("$s")
  [[ "$state" == unauthorized ]] && echo "! $s is unauthorized: unlock the phone and tap Allow on the USB debugging prompt." >&2
done < <("$adb" devices | tail -n +2)

if [[ -z "$serial" ]]; then
  case ${#devices[@]} in
    0) echo "✖ No Android device. Enable Developer options → USB debugging, connect by USB and accept the prompt." >&2; exit 1 ;;
    1) serial="${devices[0]}" ;;
    *) echo "✖ Several devices: ${devices[*]}. Pick one: npm run android:install -- <serial>" >&2; exit 1 ;;
  esac
fi

echo "Installing on $serial …"
if ! "$adb" -s "$serial" install -r "$apk"; then
  cat >&2 <<'EOF'
✖ Install failed. If it says INSTALL_FAILED_UPDATE_INCOMPATIBLE, the phone has SplitEase signed with a different key
  (e.g. an older debug or EAS build). Uninstalling it deletes that copy's local, unsynced data, so sync first
  (Account → Sync now), then uninstall it on the phone and run this again.
EOF
  exit 1
fi
echo "✔ Installed. Open SplitEase on the phone."
