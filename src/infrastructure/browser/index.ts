import * as WebBrowser from 'expo-web-browser';

/** Opens a sign-in page in a browser sheet; resolves with the link it returns to, or null if closed. */
export async function openAuthSession(url: string, returnUrl: string): Promise<string | null> {
  const r = await WebBrowser.openAuthSessionAsync(url, returnUrl);
  return r.type === 'success' ? r.url : null;
}
