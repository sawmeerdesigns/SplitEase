#!/usr/bin/env bash
# Builds a signed release APK of SplitEase against the PRODUCTION Supabase project (.env.production).
# Usage: npm run build:apk          Guide: docs/MULTI-PLATFORM-BUILD-GUIDE.md (section 6)
set -euo pipefail
cd "$(dirname "$0")/.."

# 1. Production settings (refuses a missing .env.production or a local backend).
node scripts/production-env.mjs

# 2. Upload keystore, configured outside the repo. Without it Gradle would sign with the public debug key,
#    and an APK signed with a different key can never be installed over this one.
props="${GRADLE_USER_HOME:-$HOME/.gradle}/gradle.properties"
prop() { [[ -f "$props" ]] || return 0; sed -n "s/^[[:space:]]*$1[[:space:]]*=[[:space:]]*//p" "$props" | tail -1; }
missing=()
for k in SPLITEASE_UPLOAD_STORE_FILE SPLITEASE_UPLOAD_STORE_PASSWORD SPLITEASE_UPLOAD_KEY_ALIAS SPLITEASE_UPLOAD_KEY_PASSWORD; do
  [[ -n "$(prop "$k")" ]] || missing+=("$k")
done
if (( ${#missing[@]} )); then
  cat >&2 <<EOF
✖ No upload keystore configured. Missing in $props: ${missing[*]}

Create it ONCE yourself (keytool asks for a password and your name; use the same password at both prompts):
  mkdir -p "$HOME/.android-keystores"
  keytool -genkeypair -v -storetype PKCS12 -keystore "$HOME/.android-keystores/splitease-upload.jks" \\
    -alias splitease-upload -keyalg RSA -keysize 2048 -validity 10000

Then add these 4 lines to $props (create the file if needed; it is outside the repo):
  SPLITEASE_UPLOAD_STORE_FILE=$HOME/.android-keystores/splitease-upload.jks
  SPLITEASE_UPLOAD_STORE_PASSWORD=<the password>
  SPLITEASE_UPLOAD_KEY_ALIAS=splitease-upload
  SPLITEASE_UPLOAD_KEY_PASSWORD=<the same password>

Back up the .jks file and the password (e.g. in your password manager). If you lose them, phones that
have SplitEase must uninstall it before they can install a new build.
EOF
  exit 1
fi
store="$(prop SPLITEASE_UPLOAD_STORE_FILE)"
[[ -f "$store" ]] || { echo "✖ SPLITEASE_UPLOAD_STORE_FILE points at $store, which does not exist (use an absolute path)." >&2; exit 1; }

# 3. Toolchain: Android SDK and a JDK Gradle supports (17/21; very new JDKs can break Gradle).
export ANDROID_HOME="${ANDROID_HOME:-$HOME/Library/Android/sdk}"
[[ -d "$ANDROID_HOME" ]] || { echo "✖ Android SDK not found at $ANDROID_HOME. Install Android Studio or set ANDROID_HOME." >&2; exit 1; }
if [[ -z "${JAVA_HOME:-}" ]]; then
  for jdk in /opt/homebrew/opt/openjdk@21 /opt/homebrew/opt/openjdk@17 "/Applications/Android Studio.app/Contents/jbr/Contents/Home"; do
    [[ -x "$jdk/bin/java" ]] && { export JAVA_HOME="$jdk"; break; }
  done
fi
echo "Using JAVA_HOME=${JAVA_HOME:-<system default>}"

# 4. Generate android/ (git-ignored, from app.json + plugins) and build. --rerun on the JS bundle task so a
#    changed .env.production is never skipped as "up to date" (Gradle doesn't track environment variables).
npx expo prebuild -p android --no-install
(cd android && node ../scripts/production-env.mjs ./gradlew :app:createBundleReleaseJsAndAssets --rerun :app:assembleRelease)

apk="$PWD/android/app/build/outputs/apk/release/app-release.apk"
[[ -f "$apk" ]] || { echo "✖ Build finished but $apk is missing." >&2; exit 1; }

# 5. Prove the APK talks to the production backend.
host="$(node -e 'const {parseEnv}=require("node:util");console.log(new URL(parseEnv(require("node:fs").readFileSync(".env.production","utf8")).EXPO_PUBLIC_SUPABASE_URL).host)')"
unzip -p "$apk" assets/index.android.bundle | grep -aqF "$host" || { echo "✖ The APK's JS bundle does not contain $host. Do not distribute it." >&2; exit 1; }

echo "✔ Signed release APK (backend $host):"
echo "  $apk"
echo "Install on a USB-connected phone: npm run android:install"
