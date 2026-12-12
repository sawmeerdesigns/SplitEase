/**
 * Reads a password-recovery link (splitease://reset-password#access_token=…&refresh_token=…&type=recovery,
 * or ?code=… for the PKCE flow, or an error). Everything in the URL is untrusted: only well-formed values pass.
 */
export type Recovery =
  | { kind: 'tokens'; accessToken: string; refreshToken: string }
  | { kind: 'code'; code: string }
  | { kind: 'error'; message: string };

const TOKEN = /^[A-Za-z0-9._~+/=-]{8,4096}$/;

export const parseRecoveryUrl = (url: string | null | undefined) => parseAuthUrl(url, 'recovery', 'This reset link is not valid');
/** Where Google sign-in returns (…/auth-callback#access_token=…): same shape, any link type. */
export const parseSignInUrl = (url: string | null | undefined) => parseAuthUrl(url, null, 'This sign-in link is not valid');

function parseAuthUrl(url: string | null | undefined, type: string | null, invalid: string): Recovery | null {
  if (!url) return null;
  const q = url.indexOf('?'), h = url.indexOf('#');
  const params = new URLSearchParams();
  const add = (part: string) => new URLSearchParams(part).forEach((v, k) => params.set(k, v));
  if (q >= 0) add(url.slice(q + 1, h > q ? h : undefined));
  if (h >= 0) add(url.slice(h + 1));
  const err = params.get('error_description') ?? params.get('error');
  if (err) return { kind: 'error', message: err.slice(0, 200) };
  const access = params.get('access_token'), refresh = params.get('refresh_token');
  if (access && refresh) {
    if ((type && params.get('type') !== type) || !TOKEN.test(access) || !TOKEN.test(refresh)) return { kind: 'error', message: invalid };
    return { kind: 'tokens', accessToken: access, refreshToken: refresh };
  }
  const code = params.get('code');
  if (code) return TOKEN.test(code) ? { kind: 'code', code } : { kind: 'error', message: invalid };
  return null;
}
