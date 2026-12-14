import { Platform } from 'react-native';

/**
 * What survives the trip to Google and back on the web (the page reloads): where to go after signing in,
 * and that the terms were agreed to. Native sign-in never leaves the app, so memory is enough there.
 */
const mem: Record<string, string> = {};
const store = {
  get: (k: string) => (Platform.OS === 'web' && typeof sessionStorage !== 'undefined' ? sessionStorage.getItem(k) : mem[k] ?? null),
  set: (k: string, v: string | null) => {
    if (Platform.OS === 'web' && typeof sessionStorage !== 'undefined') { if (v === null) sessionStorage.removeItem(k); else sessionStorage.setItem(k, v); }
    else if (v === null) delete mem[k]; else mem[k] = v;
  },
};

/** Only a path inside this app: never another site ("//evil.com", "https://…"). */
export const safeNext = (p?: string | null) => (p && p.startsWith('/') && !p.startsWith('//') && !p.includes('\\') ? p : null);

export const rememberNext = (p?: string | null) => store.set('fx-next', safeNext(p));
/** Where to go now that sign-in finished (read once). */
export const takeNext = () => { const p = safeNext(store.get('fx-next')); store.set('fx-next', null); return p ?? '/'; };

export const rememberConsent = (agreed: boolean) => store.set('fx-consent', agreed ? '1' : null);
export const takeConsent = () => { const c = store.get('fx-consent') === '1'; store.set('fx-consent', null); return c; };
