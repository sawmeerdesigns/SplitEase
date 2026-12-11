// Signs Android RELEASE builds with the owner's upload keystore instead of the debug key.
// The four SPLITEASE_UPLOAD_* values are Gradle properties kept OUTSIDE the repo, in ~/.gradle/gradle.properties.
// Without them Gradle falls back to the debug key (so `expo run:android --variant release` still works for testing);
// scripts/android-build.sh refuses to build a distributable APK in that case. See docs/MULTI-PLATFORM-BUILD-GUIDE.md.
const { withAppBuildGradle } = require('expo/config-plugins');

const MARKER = 'SPLITEASE_UPLOAD_STORE_FILE';
const RELEASE_CONFIG = `
        release {
            if (project.hasProperty('${MARKER}')) {
                storeFile file(${MARKER})
                storePassword SPLITEASE_UPLOAD_STORE_PASSWORD
                keyAlias SPLITEASE_UPLOAD_KEY_ALIAS
                keyPassword SPLITEASE_UPLOAD_KEY_PASSWORD
            }
        }`;

module.exports = function withReleaseSigning(config) {
  return withAppBuildGradle(config, (config) => {
    let src = config.modResults.contents;
    if (src.includes(MARKER)) return config; // already applied (prebuild without --clean)
    const withConfig = src.replace(/signingConfigs \{\n/, (m) => `${m.trimEnd()}${RELEASE_CONFIG}\n`);
    const withRelease = withConfig.replace(
      /(\n\s*release \{\n(?:\s*\/\/.*\n)*\s*)signingConfig signingConfigs\.debug/,
      `$1signingConfig project.hasProperty('${MARKER}') ? signingConfigs.release : signingConfigs.debug`,
    );
    if (withConfig === src || withRelease === withConfig) {
      throw new Error('withReleaseSigning: android/app/build.gradle template changed; update plugins/withReleaseSigning.js.');
    }
    config.modResults.contents = withRelease;
    return config;
  });
};
