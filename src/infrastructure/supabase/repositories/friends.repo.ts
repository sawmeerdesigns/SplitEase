import { useStore } from '@/store';
import type { User } from '@/core/types';
import { db, check } from './db';
import { syncNow } from './sync.repo';

/** Cloud mode: exact-email lookup via RPC (profiles are not listable). Friend must have an account. */
export async function findProfileByEmail(email: string): Promise<User | null> {
  const rows = check(await db().rpc('find_profile_by_email', { p_email: email.trim() })) as User[] | null;
  return rows?.[0] ?? null;
}

// ---------- Guests & payment QR (online actions: they need the server's answer right away) ----------

/** Cloud: link_guest() moves every reference server-side in one transaction, then the device follows. */
export async function linkGuestRemote(guestId: string, profileId: string) {
  check(await db().rpc('link_guest', { p_guest: guestId, p_profile: profileId }));
  useStore.getState().linkGuest(guestId, profileId);
  await syncNow().catch(() => {}); // the link is done on the server; a failed refresh just retries later
}
