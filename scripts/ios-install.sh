#!/usr/bin/env bash
# Builds SplitEase in Release against the PRODUCTION Supabase project and installs it on a USB-connected iPhone.
# Free Apple Personal Team: the install expires after 7 days; just run this again.
# Usage: npm run ios:install [-- <device name or UDID>]          Guide: docs/MULTI-PLATFORM-BUILD-GUIDE.md (section 5)
set -euo pipefail
cd "$(dirname "$0")/.."

node scripts/production-env.mjs

command -v xcodebuild >/dev/null && xcodebuild -version >/dev/null 2>&1 \
  || { echo "✖ Xcode not found. Install it from the App Store, open it once, then: sudo xcode-select -s /Applications/Xcode.app" >&2; exit 1; }

device="${1:-}"
if [[ -z "$device" ]]; then
  json="$(mktemp)"
  trap 'rm -f "$json"' EXIT
  xcrun devicectl list devices --json-output "$json" >/dev/null
  # Physical iPhones whose connection isn't "unavailable" (unplugged/locked away). Prints "udid<TAB>name".
  list="$(node -e '
    for (const d of JSON.parse(require("fs").readFileSync(process.argv[1], "utf8")).result.devices) {
      const p = d.properties ?? {}, hw = p.hardware ?? d.hardwareProperties ?? {}, c = p.connection ?? d.connectionProperties ?? {};
      if (hw.reality === "physical" && hw.platform === "iOS" && (c.tunnelState ?? c.state) !== "unavailable") console.log(`${hw.udid}\t${p.state?.name ?? d.deviceProperties?.name}`);
    }' "$json")"
  count="$(grep -c . <<<"$list" || true)"
  if [[ "$count" == 0 ]]; then
    echo "✖ No iPhone connected. Plug it in by USB, unlock it, tap Trust, and turn on Settings → Privacy & Security → Developer Mode." >&2
    exit 1
  elif [[ "$count" != 1 ]]; then
    echo "✖ Several iPhones connected:" >&2; echo "$list" >&2
    echo "  Pick one: npm run ios:install -- <UDID>" >&2
    exit 1
  fi
  device="$(cut -f1 <<<"$list")"
  echo "iPhone: $(cut -f2 <<<"$list") ($device)"
fi

# expo run:ios generates ios/ if needed, signs with your Personal Team (it asks which team the first time),
# bundles the JS in Release (production mode) and installs on the device.
# Re-sync the generated ios/ with app.json (bundle id, plugins, permissions); run:ios only generates it when missing.
npx expo prebuild -p ios --no-install >/dev/null
node scripts/production-env.mjs npx expo run:ios --device "$device" --configuration Release
echo "✔ Installed. First time: on the iPhone open Settings → General → VPN & Device Management → trust your Apple ID."
