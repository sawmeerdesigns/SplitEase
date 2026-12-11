import type { StartResult, VoiceHandlers } from './index';
import { errorMessage, webSupport, type WebStatus } from './support';
export type { StartResult, VoiceHandlers, VoiceSession } from './index';

/**
 * Web: the browser's own Web Speech API with processLocally = true (on-device only, per the current spec:
 * https://webaudio.github.io/web-speech-api/). If the browser doesn't have that, voice input says so and the
 * user types; we never use plain SpeechRecognition, which in Chrome sends audio to Google.
 * expo-speech-recognition's web module isn't used because it can't set processLocally.
 */
type Options = { langs: string[]; processLocally: boolean };
type Recognition = {
  lang: string;
  processLocally: boolean;
  interimResults: boolean;
  continuous: boolean;
  onstart: (() => void) | null;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((e: { error: string; message?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
};
type RecognitionCtor = {
  new (): Recognition;
  prototype: object;
  available?: (o: Options) => Promise<WebStatus>;
  install?: (o: Options) => Promise<boolean>;
};

function onDeviceCtor(): RecognitionCtor | null {
  const g = globalThis as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor };
  const C = g.SpeechRecognition ?? g.webkitSpeechRecognition;
  // All three must exist: without processLocally, setting it would be silently ignored and audio could go to a server.
  return C && typeof C.available === 'function' && typeof C.install === 'function' && 'processLocally' in C.prototype ? C : null;
}

/**
 * Call from the tap handler: installing a language pack needs a user gesture.
 * Names to expect (the native `hints`) aren't taken here: on-device Web Speech has no stable biasing API yet.
 */
export const SILENCE_MS = 2000;

export async function startListening(locale: string, h: VoiceHandlers): Promise<StartResult> {
  const C = onDeviceCtor();
  const opts = { langs: [locale], processLocally: true };
  try {
    let support = webSupport(C ? await C.available!(opts) : 'no-api', locale);
    // 'downloadable' is also what browsers report for an installed pack this site hasn't asked for yet; install() then returns true at once.
    if (support === 'install') support = (await C!.install!(opts)) ? { ok: true } : { ok: false, reason: 'Couldn’t download the speech pack for this browser. Try again later, or type it in the box instead.' };
    if (!support.ok) return support;
  } catch (e) {
    const gesture = e instanceof Error && e.name === 'NotAllowedError';
    return { ok: false, reason: gesture ? 'Tap the mic again to download the speech pack.' : `Couldn’t start voice input (${e instanceof Error ? e.message : 'unknown error'}). Type it in the box instead.` };
  }

  const r = new C!();
  r.lang = locale;
  r.processLocally = true;
  if (r.processLocally !== true) return { ok: false, reason: 'Private voice input isn’t available in this browser yet. Type it in the box instead.' };
  r.interimResults = true;
  r.continuous = false;

  let over = false;
  const finish = (quiet = false) => {
    if (over) return;
    over = true;
    r.onstart = r.onresult = r.onerror = r.onend = null;
    if (!quiet) h.onEnd();
  };
  r.onstart = () => h.onStart();
  r.onresult = (e) => h.onText(Array.from(e.results, (res) => res[0]?.transcript ?? '').join(''));
  r.onerror = (e) => {
    const m = errorMessage(e.error, e.message);
    if (m) h.onError(m);
    finish();
  };
  r.onend = () => finish();
  try {
    r.start(); // the browser asks for the microphone here
  } catch (e) {
    return { ok: false, reason: `Couldn’t start voice input (${e instanceof Error ? e.message : 'unknown error'}). Type it in the box instead.` };
  }
  return {
    ok: true,
    session: {
      stop: () => r.stop(),
      cancel: () => {
        finish(true);
        r.abort();
      },
    },
  };
}
