import { supabase } from '../client';
import { useStore } from '@/store';
import * as Linking from 'expo-linking';
import type { Recovery } from '@/core/auth/recovery';
import type { User } from '@/core/types';
import { db, check } from './db';
import { colorFor, syncNow } from './sync.repo';
import { scheduleSync } from '@/infrastructure/sync/sync';

// ---------- Auth ----------

export async function signIn(email: string, password: string, isSignUp: boolean, name?: string) {
  const auth = db().auth;
  const { data, error } = isSignUp
    ? await auth.signUp({ email, password, options: { data: { name } } })
    : await auth.signInWithPassword({ email, password });
  if (error) throw error;
  if (!data.session) throw new Error('Check your inbox to confirm your email, then sign in.');
  const id = data.user!.id;
  email = data.user!.email ?? email;
  const profile: User = { id, email, name: name || data.user!.user_metadata?.name || email.split('@')[0], color: colorFor(id) };
  check(await db().from('profiles').upsert({ id, email, name: profile.name, color: profile.color }, { onConflict: 'id', ignoreDuplicates: true }));
  useStore.getState().startSession({ userId: id, mode: 'cloud' }, { users: [profile] });
  // Signed in either way: a failed first sync shows its retry on the lists (syncState 'error'), not on the login screen.
  await syncNow().catch(() => scheduleSync(30000));
}

export async function signOut() {
  await supabase?.auth.signOut();
  useStore.getState().logout();
}


// ---------- Passwords ----------

/** Where the emailed reset link opens: the app's /reset-password screen (add it to Supabase's redirect URLs). */
export const resetRedirectUrl = () => Linking.createURL('/reset-password');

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
