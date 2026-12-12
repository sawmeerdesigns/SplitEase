/** Web: the whole tab goes to the sign-in page; it comes back to returnUrl, whose screen finishes the sign-in. */
export async function openAuthSession(url: string, _returnUrl: string): Promise<string | null> {
  window.location.assign(url);
  return null;
}
