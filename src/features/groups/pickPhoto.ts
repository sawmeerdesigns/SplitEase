import { Platform } from 'react-native';
import * as ImagePicker from 'expo-image-picker';

/** Square photo from the library. Web hands back a blob: URL that dies on reload, so it keeps the image itself as a data URL. */
export async function pickPhoto(): Promise<string | undefined> {
  const web = Platform.OS === 'web';
  const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1], quality: 0.6, base64: web });
  const a = r.canceled ? undefined : r.assets[0];
  if (!a) return undefined;
  return web && a.base64 ? shrink(`data:${a.mimeType ?? 'image/jpeg'};base64,${a.base64}`) : a.uri;
}

/** Web ignores quality/allowsEditing, so a phone photo would be several MB in saved state: crop square, 512px JPEG. */
function shrink(src: string, size = 512): Promise<string> {
  return new Promise((resolve) => {
    const img = new window.Image();
    img.onload = () => {
      const side = Math.min(img.width, img.height);
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = Math.min(size, side);
      canvas.getContext('2d')?.drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, canvas.width, canvas.height);
      resolve(canvas.toDataURL('image/jpeg', 0.8));
    };
    img.onerror = () => resolve(src);
    img.src = src;
  });
}
