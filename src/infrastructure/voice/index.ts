import { Platform } from 'react-native';
import { errorMessage, nativeSupport } from './support';

/**
 * Private voice input, iOS and Android: speech is recognised ON THE DEVICE ONLY (expo-speech-recognition with
 * requiresOnDeviceRecognition). If on-device recognition isn't available, this refuses with a reason; it never
 * falls back to Apple's or Google's servers. See docs/VOICE.md.
 */
/** Listening stops this long after the last new words (Android's recognizer and the app's own timer). */
export const SILENCE_MS = 2000;

export type VoiceHandlers = {
  /** Recognition really started (the mic is live). */
  onStart: () => void;
  /** Live transcript so far (interim and final). */
  onText: (text: string) => void;
  /** Something went wrong; the message is for the user. Always followed by onEnd. */
  onError: (message: string) => void;
  /** The session is over (finished, stopped, or failed). Called once. */
  onEnd: () => void;
};
export type VoiceSession = {
  /** Stop listening and keep what was heard (onText/onEnd still fire). */
  stop: () => void;
  /** Stop immediately; no further handler calls. Use on unmount. */
  cancel: () => void;
};
export type StartResult = { ok: true; session: VoiceSession } | { ok: false; reason: string };

/**
 * Checks on-device support and the microphone permission, then starts. Locale is BCP 47, e.g. 'en-US'.
 * `hints`: words the recognizer should expect (friends' and groups' names, "momo"): iOS contextualStrings,
 * Android EXTRA_BIASING_STRINGS (13+). They bias recognition on the device; nothing is sent anywhere.
 */
export async function startListening(locale: string, h: VoiceHandlers, hints: string[] = []): Promise<StartResult> {
  let M: typeof import('expo-speech-recognition').ExpoSpeechRecognitionModule;
  try {
    M = (await import('expo-speech-recognition')).ExpoSpeechRecognitionModule;
  } catch {
    return { ok: false, reason: 'Voice input needs the installed app (a development or release build); Expo Go doesn’t include it. Type it in the box instead.' };
  }
  try {
    const apiLevel = Platform.OS === 'android' ? Number(Platform.Version) : 0;
    const onDeviceAvailable = M.supportsOnDeviceRecognition();
    const support = nativeSupport(
      {
        os: Platform.OS,
        apiLevel,
        recognitionAvailable: M.isRecognitionAvailable(),
        onDeviceAvailable,
        // No service package: with requiresOnDeviceRecognition on Android 13+ the library always uses
        // SpeechRecognizer.createOnDeviceSpeechRecognizer, and this asks that same recognizer what's downloaded.
        installedLocales: Platform.OS === 'android' && apiLevel >= 33 && onDeviceAvailable ? (await M.getSupportedLocales({})).installedLocales : [],
      },
      locale,
    );
    if (!support.ok) return support;
    // iOS asks for microphone + speech recognition, Android for the microphone.
    if (!(await M.requestPermissionsAsync()).granted) return { ok: false, reason: errorMessage('not-allowed') ?? '' };
  } catch (e) {
    return { ok: false, reason: `Couldn’t start voice input (${e instanceof Error ? e.message : 'unknown error'}). Type it in the box instead.` };
  }

  let over = false;
  const subs = [
    M.addListener('start', () => h.onStart()),
    M.addListener('result', (e) => h.onText(e.results[0]?.transcript ?? '')),
    M.addListener('error', (e) => {
      const m = errorMessage(e.error, e.message);
      if (m) h.onError(m);
      finish(); // don't rely on 'end' following an error
    }),
    M.addListener('end', () => finish()),
  ];
  function finish(quiet = false) {
    if (over) return;
    over = true;
    subs.forEach((s) => s.remove());
    if (!quiet) h.onEnd();
  }

  M.start({
    lang: locale,
    interimResults: true,
    addsPunctuation: true,
    requiresOnDeviceRecognition: true,
    // Apple suggests at most 100 phrases
    contextualStrings: [...new Set(hints.map((s) => s.trim()).filter(Boolean))].slice(0, 100),
    // End after ~2 s of silence (the recognizer may ignore it; VoiceInput also stops after 2 s without new words)
    androidIntentOptions: { EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS: SILENCE_MS },
  });
  return {
    ok: true,
    session: {
      stop: () => M.stop(),
      cancel: () => {
        finish(true);
        M.abort();
      },
    },
  };
}
