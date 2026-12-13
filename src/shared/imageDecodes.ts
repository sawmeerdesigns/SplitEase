import { Platform } from 'react-native';

/** Said when a picked photo can't be shown here (an iPhone HEIC photo outside Safari). */
export const UNREADABLE_PHOTO = 'This browser can’t open that photo. It’s probably an iPhone HEIC photo: save it as JPEG or PNG (or take a screenshot) and choose that, or use Safari.';

/** Web: can this browser draw the image? HEIC only works in Safari. Native pickers hand over JPEG, so always true there. */
export function imageDecodes(uri: string): Promise<boolean> {
  if (Platform.OS !== 'web') return Promise.resolve(true);
  return new Promise((resolve) => {
    const img = new window.Image();
    img.onload = () => resolve(img.naturalWidth > 0);
    img.onerror = () => resolve(false);
    img.src = uri;
  });
}
