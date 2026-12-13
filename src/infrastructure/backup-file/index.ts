// Backup / CSV files on iOS and Android: written to the cache and handed to the share sheet (Save to Files,
// Mail, Drive…); read back with the system file picker.
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';

export async function saveTextFile(name: string, mime: string, text: string): Promise<void> {
  const file = new File(Paths.cache, name);
  if (file.exists) file.delete();
  file.create();
  file.write(text);
  if (!(await Sharing.isAvailableAsync())) throw new Error('Sharing is not available on this device');
  await Sharing.shareAsync(file.uri, { mimeType: mime, dialogTitle: name, UTI: mime === 'text/csv' ? 'public.comma-separated-values-text' : 'public.json' });
}

/** The picked file's text, or null when the picker was closed. */
export async function pickTextFile(): Promise<string | null> {
  const r = await File.pickFileAsync({ mimeTypes: ['application/json', 'text/plain', '*/*'] });
  return r.canceled ? null : r.result.text();
}
