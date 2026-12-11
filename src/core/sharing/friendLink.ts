/** What a profile QR holds: an app link that opens "Add person" with the email filled in. */
export const friendLink = (email: string) => `splitease://friend/new?email=${encodeURIComponent(email.trim())}`;

/** The email inside a scanned code: a SplitEase friend link, or a bare email address. Anything else: null. */
export function parseFriendLink(text: string): string | null {
  const t = text.trim();
  const m = t.match(/^splitease:\/\/friend\/new\?(?:.*&)?email=([^&#]+)/i);
  let email = t;
  if (m) {
    try { email = decodeURIComponent(m[1]); } catch { return null; }
  }
  return /^[^\s@/:?#&]+@[^\s@/:?#&]+\.[^\s@/:?#&]+$/.test(email) ? email : null;
}
