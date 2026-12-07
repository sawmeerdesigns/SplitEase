/**
 * On-device text recognition (free, no key, no network): Google ML Kit on Android, Apple Vision on iOS,
 * via expo-text-extractor. It's a native module, so it needs a development/release build; in Expo Go
 * the import fails and the caller falls back to manual entry with this message.
 */
export type OcrResult = { ok: true; lines: string[] } | { ok: false; reason: string };

export async function recognizeText(uri: string): Promise<OcrResult> {
  let mod: typeof import('expo-text-extractor');
  try {
    mod = await import('expo-text-extractor');
  } catch {
    return { ok: false, reason: 'Receipt scanning needs the installed app (a development or release build); Expo Go doesn’t include the text recognizer. Enter the items by hand below.' };
  }
  if (!mod.isSupported) return { ok: false, reason: 'Text recognition isn’t supported on this device. Enter the items by hand below.' };
  try {
    const lines = await mod.extractTextFromImage(uri);
    return { ok: true, lines: Array.isArray(lines) ? lines.filter((l): l is string => typeof l === 'string') : [] };
  } catch (e) {
    return { ok: false, reason: `Couldn’t read the photo (${e instanceof Error ? e.message : 'unknown error'}). Try a sharper photo, or enter the items by hand.` };
  }
}
