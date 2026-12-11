import { Platform } from 'react-native';
import * as ImagePicker from 'expo-image-picker';

/** Square photo from the library. Web hands back a blob: URL that dies on reload, so it keeps the image itself as a data URL. */
export async function pickPhoto(): Promise<string | undefined> {
  const web = Platform.OS === 'web';
  const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1], quality: 0.6, base64: web });
  const a = r.canceled ? undefined : r.assets[0];
  if (!a) return undefined;
  return web && a.base64 ? `data:${a.mimeType ?? 'image/jpeg'};base64,${a.base64}` : a.uri;
}
