import { supabase } from '../client';
import { SUPABASE_KEY, SUPABASE_URL } from '@/config/env';
import { useStore } from '@/store';
import * as Linking from 'expo-linking';
import type { User as AuthUser } from '@supabase/supabase-js';
import { parseSignInUrl, type Recovery } from '@/core/auth/recovery';
import { openAuthSession } from '@/infrastructure/browser';
import type { User } from '@/core/types';
import { db, check } from './db';
import { colorFor, syncNow } from './sync.repo';
import { scheduleSync } from '@/infrastructure/sync/sync';
import { stopAllBalanceShares } from './balanceShare.repo';

// ---------- Auth ----------

/** Which terms and privacy policy a new account agreed to (bump when either changes in substance). */
export const CONSENT_VERSION = '2026-12-14';
const consent = () => ({ consent: { version: CONSENT_VERSION, at: new Date().toISOString() } });

/** Keeps the record of consent on the account (Supabase user metadata): who agreed, to which version, when. */
export async function recordConsent() {
  const { error } = await db().auth.updateUser({ data: consent() });
  if (error) console.warn('consent not recorded', error.message);
}

/** Whether the signed-in account still has to agree to the current terms (made before consent was asked, or older version). */
export async function consentNeeded(): Promise<boolean> {
  if (!supabase) return false;
  const { data } = await supabase.auth.getUser(); // from the server: offline, nothing is asked until next time
  return !!data.user && data.user.user_metadata?.consent?.version !== CONSENT_VERSION;
}

export async function signIn(email: string, password: string, isSignUp: boolean, name?: string) {
  const auth = db().auth;
  const { data, error } = isSignUp
    ? await auth.signUp({ email, password, options: { data: { name, ...consent() } } })
    : await auth.signInWithPassword({ email, password });
  if (error) throw error;
  if (!data.session) throw new Error('Check your inbox to confirm your email, then sign in.');
  await startCloudSession(data.user!, name);
}

/**
 * Google, through Supabase. Native: an in-app browser sheet hands the return link straight back.
 * Web: the page goes to Google and comes back to /auth-callback, which calls finishGoogleSignIn.
 */
/**
 * Whether this Supabase project has Google turned on. Without the check, a project where it's off sends the browser
 * to a bare JSON error page ("provider is not enabled") instead of an error the app can show.
 */
async function googleEnabled(): Promise<boolean> {
  try {
    const r = await fetch(`${SUPABASE_URL}/auth/v1/settings`, { headers: { apikey: SUPABASE_KEY ?? '' } });
    return !!(await r.json())?.external?.google;
  } catch {
    return true; // can't tell (offline?): let the real request report what's wrong
  }
}

export async function signInWithGoogle(): Promise<boolean> {
  if (!(await googleEnabled())) {
    throw new Error(__DEV__
      ? 'Google sign-in is off on the local server. Add the Google client id and secret to supabase/.env, then restart Supabase (see supabase/config.jsonc)'
      : 'Google sign-in isn’t available right now. Use your email instead');
  }
  const redirectTo = appUrl('/auth-callback');
  const { data, error } = await db().auth.signInWithOAuth({ provider: 'google', options: { redirectTo, skipBrowserRedirect: true } });
  if (error) throw error;
  const back = await openAuthSession(data.url, redirectTo);
  if (!back) return false; // closed the sheet (native) or left the page (web)
  await finishGoogleSignIn(back);
  return true;
}

export async function finishGoogleSignIn(url: string) {
  const r = parseSignInUrl(url);
  if (!r) throw new Error('Google didn’t send a sign-in back. Try again');
  if (r.kind === 'error') throw new Error(r.message);
  const auth = db().auth;
  const { data, error } = r.kind === 'code'
    ? await auth.exchangeCodeForSession(r.code)
    : await auth.setSession({ access_token: r.accessToken, refresh_token: r.refreshToken });
  if (error) throw error;
  // Already this account (Android hands the link to /auth-callback after the sheet finished it): keep its data.
  const now = useStore.getState().session;
  if (now?.mode === 'cloud' && now.userId === data.user!.id) return;
  await startCloudSession(data.user!); // replaces the demo, or whoever was signed in before
}

async function startCloudSession(user: AuthUser, name?: string) {
  const id = user.id;
  const email = user.email ?? '';
  const meta = user.user_metadata ?? {};
  const profile: User = { id, email, name: name || meta.name || meta.full_name || email.split('@')[0], color: colorFor(id) };
  check(await db().from('profiles').upsert({ id, email, name: profile.name, color: profile.color }, { onConflict: 'id', ignoreDuplicates: true }));
  useStore.getState().startSession({ userId: id, mode: 'cloud' }, { users: [profile] });
  // Signed in either way: a failed first sync shows its retry on the lists (syncState 'error'), not on the login screen.
  await syncNow().catch(() => scheduleSync(30000));
}

export async function signOut() {
  // The app leaves at once; the server revokes the session behind. If that request fails, the saved session is still
  // cleared on this device so it can't come back on the next launch.
  // ponytail: a sign-in finished before the revoke settles could race it; typing credentials takes longer than the request
  const local = () => supabase?.auth.signOut({ scope: 'local' });
  supabase?.auth.signOut().then(({ error }) => error && local(), local);
  useStore.getState().logout();
}


/**
 * Delete my account for good (Settings). Files go first through the Storage API (SQL can't remove them):
 * my profile picture, payment QR and the receipt copies on my share links. Then the server removes the rest
 * (delete_my_account: shared expenses stay for the others, under "Deleted user") and this device signs out.
 */
export async function deleteAccount() {
  const me = useStore.getState().session!.userId;
  await stopAllBalanceShares();
  await db().storage.from('avatars').remove([`${me}/avatar.jpg`]);
  await db().storage.from('payment-qr').remove([`${me}/qr.jpg`]);
  check(await db().rpc('delete_my_account'));
  await supabase?.auth.signOut({ scope: 'local' });
  useStore.getState().logout();
}

// ---------- Passwords ----------

/**
 * The app's own link to a route, for Supabase's redirect list (exact match). Release builds make `fracx:///path`, which
 * doesn't match `fracx://path`, so Supabase sent Google sign-in to the website instead: drop the extra slash.
 */
export const appUrl = (path: string) => Linking.createURL(path).replace(':///', '://');

/** Where the emailed reset link opens: the app's /reset-password screen (add it to Supabase's redirect URLs). */
export const resetRedirectUrl = () => appUrl('/reset-password');

export async function requestPasswordReset(email: string) {
  const { error } = await db().auth.resetPasswordForEmail(email.trim(), { redirectTo: resetRedirectUrl() });
  if (error) throw error;
}

/** Turn a recovery link into a (temporary) auth session, so the new password can be set. */
export async function startRecovery(r: Recovery) {
  if (r.kind === 'error') throw new Error(r.message);
  const auth = db().auth;
  const me = useStore.getState().session;
  const before = me?.mode === 'cloud' ? (await auth.getSession()).data.session : null;
  const { data, error } = r.kind === 'code'
    ? await auth.exchangeCodeForSession(r.code)
    : await auth.setSession({ access_token: r.accessToken, refresh_token: r.refreshToken });
  if (error) throw error;
  // Signed in as someone else: put their session back (the next sync would see a stranger and sign them
  // out, dropping unsynced changes) and refuse the link.
  if (me?.mode === 'cloud' && data.session?.user.id !== me.userId) {
    if (before) await auth.setSession({ access_token: before.access_token, refresh_token: before.refresh_token });
    else await auth.signOut({ scope: 'local' });
    throw new Error('This link is for a different account. Log out first, then open it again');
  }
}

export async function setNewPassword(password: string) {
  const { error } = await db().auth.updateUser({ password });
  if (error) throw error;
}

/** Whether this account signs in with an email and password (then changing it asks for the current one). Google-only: false. */
export async function hasEmailPassword(): Promise<boolean> {
  const { data } = await db().auth.getUser();
  return !!data.user?.identities?.some((i) => i.provider === 'email');
}

/** Change my password; with `current`, it's checked first by signing in with it (same account, a fresh session). */
export async function changePassword(current: string | null, next: string) {
  if (current !== null) {
    const { data } = await db().auth.getUser();
    const { error } = await db().auth.signInWithPassword({ email: data.user?.email ?? '', password: current });
    if (error) throw new Error('Your current password isn’t right');
  }
  await setNewPassword(next);
}
