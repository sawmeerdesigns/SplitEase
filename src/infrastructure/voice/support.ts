/**
 * Pure decisions for on-device voice input (no React Native, no browser APIs), so they can be tested with node:test.
 * Every "no" here means the user types instead: there is never a fallback to cloud recognition.
 */
export type VoiceSupport = { ok: true } | { ok: false; reason: string };

const TYPE_IT = 'Type it in the box instead.';

/** "en_US" and "en-us" are the same locale as "en-US". */
export const sameLocale = (a: string, b: string) => a.replace(/_/g, '-').toLowerCase() === b.replace(/_/g, '-').toLowerCase();

export type NativeCaps = {
  os: string;
  /** Android API level (Platform.Version); ignored on iOS. */
  apiLevel: number;
  recognitionAvailable: boolean;
  onDeviceAvailable: boolean;
  /** Android only: locales whose offline model is downloaded (getSupportedLocales().installedLocales). */
  installedLocales: string[];
};

export function nativeSupport(c: NativeCaps, locale: string): VoiceSupport {
  if (c.os !== 'ios' && c.os !== 'android') return { ok: false, reason: `Voice input isn’t available here. ${TYPE_IT}` };
  // Below Android 13 the library can only *prefer* offline (EXTRA_PREFER_OFFLINE), which may still use the network.
  if (c.os === 'android' && c.apiLevel < 33) return { ok: false, reason: `Private voice input needs Android 13 or newer. ${TYPE_IT}` };
  if (!c.recognitionAvailable || !c.onDeviceAvailable) {
    return { ok: false, reason: `This ${c.os === 'ios' ? 'iPhone' : 'phone'} can’t recognise speech on the device. ${TYPE_IT}` };
  }
  if (c.os === 'android' && !c.installedLocales.some((l) => sameLocale(l, locale))) {
    return {
      ok: false,
      reason: `Download the ${languageName(locale)} speech model first: Settings → Security and privacy → More privacy settings → Android System Intelligence → On-device speech recognition (the path differs on some phones). ${TYPE_IT}`,
    };
  }
  return { ok: true };
}

/** Result of the browser's SpeechRecognition.available({ processLocally: true }), or 'no-api' when the browser lacks it. */
export type WebStatus = 'no-api' | 'unavailable' | 'downloadable' | 'downloading' | 'available';

/** 'install' = the language pack must be installed (SpeechRecognition.install) before starting. */
export function webSupport(status: WebStatus, locale: string): VoiceSupport | 'install' {
  if (status === 'available') return { ok: true };
  if (status === 'downloadable' || status === 'downloading') return 'install';
  if (status === 'unavailable') return { ok: false, reason: `This browser can’t recognise ${languageName(locale)} on the device. ${TYPE_IT}` };
  return { ok: false, reason: `Private voice input isn’t available in this browser yet. ${TYPE_IT}` };
}

/**
 * Error event -> message for the user, or null for "ended quietly" (cancelled, or nothing heard).
 * Codes are the Web Speech API's, which expo-speech-recognition reuses on iOS and Android.
 */
export function errorMessage(code: string, message = ''): string | null {
  if (code === 'aborted' || code === 'no-speech' || code === 'speech-timeout') return null;
  // iOS reports "on-device unavailable for this locale" as not-allowed (after permission was already granted).
  if (code === 'not-allowed' && /on-device/i.test(message)) return `On-device recognition isn’t available for this language. ${TYPE_IT}`;
  if (code === 'not-allowed') return 'Allow the microphone in Settings, then try again.';
  // On the web, processLocally + no local model fails with service-not-allowed rather than using a server.
  if (code === 'service-not-allowed' || code === 'language-not-supported') return `On-device recognition isn’t available right now. ${TYPE_IT}`;
  if (code === 'audio-capture') return 'Couldn’t use the microphone. Check no other app is using it, then try again.';
  if (code === 'interrupted') return 'Listening was interrupted. Tap the mic to try again.';
  return 'Couldn’t hear that. Try again, or type it.';
}

function languageName(locale: string) {
  return locale.toLowerCase().startsWith('en') ? 'English' : locale.toLowerCase().startsWith('ne') ? 'Nepali' : locale;
}
