import { AppState } from 'react-native';
import { supabase } from './supabase';
import { expenseNeeds, followParents, isRejection, membersToPush, mergeExpenses, mergeRows, settlementNeeds } from '@/core/sync/syncMerge';
import { pushStatus } from '@/core/settlements/settlements';
import { notify } from '@/components/ui';
import { COLORS, useStore, type Data } from '@/store';
import * as Linking from 'expo-linking';
import { parsePrefs } from '@/core/notifications/notifications';
import type { Recovery } from '@/core/auth/recovery';
import type { Activity, AppNotification, BillItem, Comment, Currency, Expense, Group, ItemSplit, NotificationPrefs, PaymentProfile, Settlement, User } from '@/core/types';

const db = () => {
  if (!supabase) throw new Error('Supabase is not configured. Add EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY to .env');
  return supabase;
};
const check = <T,>({ data, error }: { data: T; error: unknown }) => {
  if (error) throw error;
  return data;
};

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

/** Cloud mode: exact-email lookup via RPC (profiles are not listable). Friend must have an account. */
export async function findProfileByEmail(email: string): Promise<User | null> {
  const rows = check(await db().rpc('find_profile_by_email', { p_email: email.trim() })) as User[] | null;
  return rows?.[0] ?? null;
}

// ---------- Sync: push dirty local rows, then pull the server truth ----------

let running: Promise<void> | null = null;
export const syncNow = () =>
  (running ??= (async () => {
    useStore.setState({ syncState: 'syncing' });
    try {
      await doSync();
      useStore.setState({ syncState: 'idle' });
      // Edited while this run was in flight (its push snapshot was already taken): go again right away.
      if (useStore.getState().dirty.length) scheduleSync(0);
    } catch (e) {
      useStore.setState({ syncState: 'error' });
      throw e;
    }
  })().finally(() => (running = null)));

type Row = { id: string };
const findRow = (s: Data, id: string): Row | undefined =>
  s.groups.find((x) => x.id === id) ?? s.expenses.find((x) => x.id === id) ?? s.settlements.find((x) => x.id === id) ?? s.activity.find((x) => x.id === id)
  ?? s.users.find((x) => x.id === id) ?? s.notifications.find((x) => x.id === id);
const colorFor = (id: string) => COLORS[parseInt(id.slice(0, 2), 16) % COLORS.length]; // stable per person

async function doSync() {
  const s = useStore.getState();
  if (s.session?.mode !== 'cloud') return;
  // Auth session gone (refresh token revoked, e.g. signed out everywhere): requests would run as anon,
  // every push gets rejected and every pull comes back empty, wiping the workspace. Stop and sign out.
  const { data: auth, error: authError } = await db().auth.getSession();
  if (authError) throw authError; // couldn't refresh (offline?): retry later, keep everything
  if (auth.session?.user.id !== s.session.userId) {
    s.logout();
    notify('Signed out', 'Your session ended. Sign in again to keep syncing.');
    return;
  }
  // Snapshot what we push; a row edited while the push is in flight stays dirty for the next round.
  const pushed = new Map(s.dirty.map((id) => [id, JSON.stringify(findRow(s, id) ?? null)]));
  const { failed, rejected } = await push(s, new Set(s.dirty));
  const after = useStore.getState();
  // Optimistic UI: local writes already showed instantly. Rejected rows are un-dirtied too, so the pull
  // below rolls them back to the server copy (or removes them if they never existed there).
  after.clearDirty([...pushed].filter(([id, json]) => !failed.has(id) && JSON.stringify(findRow(after, id) ?? null) === json).map(([id]) => id));
  await pull();
  // Recurring occurrences are generated from the fresh server copy of each template (never a stale one).
  useStore.getState().runRecurring();
  useStore.getState().markSynced();
  if (rejected.size) notify('Change undone', `The server didn't accept this, so it was rolled back:\n${[...new Set(rejected.values())].join('\n')}`);
  if (failed.size) throw new Error(`Some changes couldn't reach the server yet and will retry:\n${[...new Set(failed.values())].join('\n')}`);
}

/**
 * failed: rows that couldn't reach the server (stay dirty, retry). rejected: rows the server refused
 * (rolled back by the next pull). Either way, one bad expense can't block everything queued behind it.
 */
async function push(s: Data & { session: { userId: string } | null }, dirty: Set<string>) {
  const me = s.session!.userId;
  const failed = new Map<string, string>();
  const rejected = new Map<string, string>();
  const skip = (id: string | null | undefined) => !!id && (failed.has(id) || rejected.has(id));
  // Guests and accounts share one id space locally; the server keeps them in separate columns.
  const guests = new Set(s.users.filter((u) => u.guest).map((u) => u.id));
  const who = (id: string, prefix = '') => (guests.has(id) ? { [`${prefix}guest_id`]: id } : { [`${prefix}${prefix ? 'id' : 'user_id'}`]: id });
  // Every row is pushed on its own: a rejected or failed one is reported and skipped, so it can't
  // block everything queued behind it. ponytail: one request per row; batch if offline queues get big.
  const each = async (id: string, label: string, fn: () => Promise<unknown>) => {
    try {
      await fn();
    } catch (err: any) {
      (isRejection(err) ? rejected : failed).set(id, `${label}: ${err?.message ?? err}`);
    }
  };
  // Guests first: groups, expenses and payments below reference them.
  for (const u of s.users.filter((x) => x.guest && x.guest.createdBy === me && dirty.has(x.id))) {
    await each(u.id, `Guest "${u.name}"`, async () =>
      check(await db().from('guest_profiles').upsert({ id: u.id, display_name: u.name, note: u.guest!.note }, { onConflict: 'id' })));
  }

  // A new group skipped for its guest is recorded now, so its expenses/payments/activity skip too.
  followParents(failed, s, dirty);
  followParents(rejected, s, dirty);
  for (const g of s.groups.filter((x) => dirty.has(x.id) && !skip(x.id))) {
    await each(g.id, `Group "${g.name}"`, async () => {
      check(await db().from('groups').upsert({
        id: g.id, name: g.name, emoji: g.emoji, color: g.color, currency: g.currency, simplify_debts: g.simplifyDebts, created_at: g.createdAt,
      }, { onConflict: 'id' }));
      const { users, guestIds } = membersToPush(g, (id) => guests.has(id));
      if (users.length) check(await db().from('group_members').upsert(users.map((user_id) => ({ group_id: g.id, user_id })), { onConflict: 'group_id,user_id', ignoreDuplicates: true }));
      if (guestIds.length) check(await db().from('group_members').upsert(guestIds.map((guest_id) => ({ group_id: g.id, guest_id })), { onConflict: 'group_id,guest_id', ignoreDuplicates: true }));
    });
  }

  // One atomic RPC per expense (row + payers + splits, validated server-side).
  for (const e of s.expenses.filter((x) => dirty.has(x.id) && !expenseNeeds(x).some(skip))) {
    await each(e.id, `"${e.description}"`, () => pushExpense(me, e, who));
  }

  // Comments push on their own (dirty by comment id), so commenting never re-saves the expense.
  for (const e of s.expenses) {
    if (skip(e.id)) continue;
    for (const c of e.comments.filter((x) => x.userId === me && dirty.has(x.id))) {
      await each(c.id, `Comment on "${e.description}"`, async () =>
        check(await db().from('expense_comments').upsert({ id: c.id, expense_id: e.id, user_id: me, text: c.text, created_at: c.at }, { onConflict: 'id', ignoreDuplicates: true })));
    }
  }

  // Settlements and activity are insert-once (re-push is a no-op). A recipient's confirm/reject goes
  // through respond_settlement(), which the server allows for the recipient only and which is idempotent.
  for (const x of s.settlements.filter((x) => dirty.has(x.id) && !settlementNeeds(x).some(skip))) {
    await each(x.id, 'A payment', async () => {
      if ((x.createdBy ?? me) === me) {
        check(await db().from('settlements').upsert({
          id: x.id, group_id: x.groupId, ...who(x.fromId, 'from_'), ...who(x.toId, 'to_'), amount: x.amount, currency: x.currency, method: x.method, date: x.date,
          status: pushStatus(x, me, guests.has(x.toId)), note: x.note ?? '',
        }, { onConflict: 'id', ignoreDuplicates: true }));
      }
      if (x.toId === me && x.status && x.status !== 'pending' && (x.createdBy ?? me) !== me) {
        check(await db().rpc('respond_settlement', { p_id: x.id, p_accept: x.status === 'confirmed' }));
      }
    });
  }
  for (const n of s.notifications.filter((n) => dirty.has(n.id) && n.readAt)) {
    await each(n.id, 'A notification', async () => check(await db().from('notifications').update({ read_at: n.readAt }).eq('id', n.id)));
  }
  // Activity for a rejected expense/group would violate its FK — it waits with that row.
  for (const a of s.activity.filter((a) => dirty.has(a.id) && a.userId === me && !skip(a.expenseId) && !skip(a.groupId))) {
    await each(a.id, 'An activity entry', async () =>
      check(await db().from('activity').upsert({
        id: a.id, group_id: a.groupId, expense_id: a.expenseId ?? null, type: a.type, text: a.text, category: a.category ?? null, at: a.at,
      }, { onConflict: 'id', ignoreDuplicates: true })));
  }
  // Rows follow their guest/group/expense: retry together, or roll back together.
  followParents(failed, s, dirty);
  followParents(rejected, s, dirty);
  return { failed, rejected };
}

async function pushExpense(me: string, e: Expense, who: (id: string) => Record<string, string>) {
  let receipt: string | null;
  try {
    receipt = await uploadReceipt(me, e);
  } catch (err) {
    if (!isRejection(err)) throw err; // offline: retry the whole expense later
    // The photo was refused (type, size): never let that roll back the expense itself.
    notify('Receipt not attached', `"${e.description}" was saved without its photo: ${(err as Error)?.message ?? err}`);
    receipt = null;
  }
  if (receipt !== e.receiptUri) useStore.getState().replaceData({ expenses: useStore.getState().expenses.map((x) => (x.id === e.id ? { ...x, receiptUri: receipt } : x)) });
  check(await db().rpc('save_expense', {
    e: {
      id: e.id, group_id: e.groupId, description: e.description, category: e.category, amount: e.amount, currency: e.currency,
      original_amount: e.originalAmount, original_currency: e.originalCurrency, exchange_rate: e.exchangeRate,
      split_mode: e.splitMode, split_inputs: e.splitInputs, payer_inputs: e.payerInputs ?? [], date: e.date, notes: e.notes, receipt_url: receipt,
      recurring: e.recurring, last_recurred_at: e.lastRecurredAt ?? null, deleted_at: e.deletedAt ?? null,
      // The itemised bill is validated and written in the same transaction (dropped when the mode isn't 'items').
      receipt: e.splitMode === 'items' && e.itemSplit && !e.deletedAt ? receiptPayload(e, e.itemSplit, who) : null,
    },
    payers: e.payers.map((p) => ({ ...who(p.userId), amount: p.amount })),
    splits: e.splits.map((p) => ({ ...who(p.userId), amount: p.amount })),
  }));
  // Photo removed: delete my copy so others can't keep downloading it. ponytail: one extra request per
  // photo-less push and only my own upload; track the previous path if another member's upload matters.
  if (!receipt) await db().storage.from('receipts').remove([`${me}/${e.id}.jpg`]).catch(() => {});
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function receiptPayload(e: Expense, s: ItemSplit, who: (id: string) => Record<string, string>) {
  return {
    merchant: s.merchant ?? '', subtotal: s.items.reduce((a, i) => a + i.price, 0), tax: s.tax, service_charge: s.serviceCharge, discount: s.discount,
    total: e.originalAmount, allocation: s.allocation, manual_extras: s.manualExtras,
    items: s.items.map((i) => ({
      id: UUID.test(i.id) ? i.id : null, name: i.name.trim() || 'Item', quantity: i.quantity, unit_price: Math.round(i.price / i.quantity), total_price: i.price,
      assignees: i.assignees.filter((a) => a.weight > 0).map((a) => ({ ...who(a.userId), portion: a.weight })),
    })),
  };
}

async function uploadReceipt(me: string, e: Expense): Promise<string | null> {
  const uri = e.receiptUri;
  if (!uri || uri.startsWith('storage:')) return uri;
  const path = `${me}/${e.id}.jpg`;
  let blob: Blob;
  try {
    blob = await (await fetch(uri)).blob();
  } catch {
    return null; // local file is gone (reloaded blob: URL, purged cache): save the expense without it
  }
  check(await db().storage.from('receipts').upload(path, blob, { upsert: true, contentType: 'image/jpeg' }));
  return `storage:${path}`;
}

export async function receiptUrl(uri: string): Promise<string> {
  if (/^https?:/i.test(uri)) return ''; // only our own storage or this device's files, never a URL someone typed in
  if (!uri.startsWith('storage:')) return uri;
  const { data } = await db().storage.from('receipts').createSignedUrl(uri.slice(8), 3600);
  return data?.signedUrl ?? '';
}

// ---------- Guests & payment QR (online actions: they need the server's answer right away) ----------

/** Cloud: link_guest() moves every reference server-side in one transaction, then the device follows. */
export async function linkGuestRemote(guestId: string, profileId: string) {
  check(await db().rpc('link_guest', { p_guest: guestId, p_profile: profileId }));
  useStore.getState().linkGuest(guestId, profileId);
  await syncNow().catch(() => {}); // the link is done on the server; a failed refresh just retries later
}

/** Displayable URL for a stored QR (short-lived signed URL; the bucket is private). */
export async function qrImageUrl(qrUri: string): Promise<string> {
  if (!qrUri.startsWith('storage:')) return qrUri;
  const { data, error } = await db().storage.from('payment-qr').createSignedUrl(qrUri.slice(8), 600);
  if (error || !data?.signedUrl) throw error ?? new Error('Could not load the QR image');
  return data.signedUrl;
}

/**
 * Cloud: save my payment details. qr: a new local image uri to upload (replaces the old one at the same
 * path), 'keep' the current one, or 'remove' it. Only after the server accepts does the device update.
 */
export async function savePaymentProfileRemote(me: string, providerName: string, accountDisplayName: string, qr: string | 'keep' | 'remove') {
  const current = useStore.getState().paymentProfiles.find((p) => p.userId === me);
  let path: string | null = current?.qrUri?.startsWith('storage:') ? current.qrUri.slice(8) : null;
  if (qr === 'remove' && path) {
    check(await db().storage.from('payment-qr').remove([path]));
    path = null;
  } else if (qr !== 'keep' && qr !== 'remove') {
    path = `${me}/qr.jpg`;
    const blob = await (await fetch(qr)).blob();
    check(await db().storage.from('payment-qr').upload(path, blob, { upsert: true, contentType: blob.type || 'image/jpeg' }));
  }
  check(await db().from('payment_profiles').upsert(
    { user_id: me, provider_name: providerName, account_display_name: accountDisplayName, qr_path: path },
    { onConflict: 'user_id' },
  ));
  useStore.getState().setPaymentProfile(me, { userId: me, providerName, accountDisplayName, qrUri: path && `storage:${path}` });
}

export async function deletePaymentProfileRemote(me: string) {
  const current = useStore.getState().paymentProfiles.find((p) => p.userId === me);
  if (current?.qrUri?.startsWith('storage:')) check(await db().storage.from('payment-qr').remove([current.qrUri.slice(8)]));
  check(await db().from('payment_profiles').delete().eq('user_id', me));
  useStore.getState().setPaymentProfile(me, null);
}

// ---------- Account (online actions: they need the server's answer right away) ----------

/** Signed URLs for profile pictures (the avatars bucket is private). One request; refreshed on every pull. */
async function signAvatars(paths: string[]): Promise<Record<string, string>> {
  if (!paths.length) return {};
  const { data } = await db().storage.from('avatars').createSignedUrls(paths, 7 * 86400);
  return Object.fromEntries((data ?? []).flatMap((x) => (x.signedUrl && x.path ? [[x.path, x.signedUrl]] : [])));
}

// A pull must not apply settings it read before (or while) a settings save ran: it would revert the change.
let settingsSaves = 0, settingsSaving = 0;

/** Name, display currency and notification preferences live on the profile row (validated by its constraints). */
export async function updateProfileRemote(patch: { name?: string; defaultCurrency?: Currency; notificationPrefs?: NotificationPrefs }) {
  const me = useStore.getState().session!.userId;
  settingsSaves++;
  settingsSaving++;
  try {
    check(await db().from('profiles').update({
      ...(patch.name !== undefined && { name: patch.name }),
      ...(patch.defaultCurrency && { default_currency: patch.defaultCurrency }),
      ...(patch.notificationPrefs && { notification_prefs: patch.notificationPrefs }),
    }).eq('id', me));
  } finally {
    settingsSaving--;
  }
}

/** Upload (or with null, remove) my profile picture: <uid>/avatar.jpg in the private avatars bucket. */
export async function setAvatarRemote(uri: string | null): Promise<string | undefined> {
  const me = useStore.getState().session!.userId;
  const path = `${me}/avatar.jpg`;
  if (!uri) {
    check(await db().from('profiles').update({ avatar_path: null }).eq('id', me));
    check(await db().storage.from('avatars').remove([path]));
    return undefined;
  }
  const blob = await (await fetch(uri)).blob();
  check(await db().storage.from('avatars').upload(path, blob, { upsert: true, contentType: blob.type || 'image/jpeg' }));
  check(await db().from('profiles').update({ avatar_path: path }).eq('id', me));
  return (await signAvatars([path]))[path];
}

/** The server only lets the group's creator remove someone whose balance there is exactly zero. */
export async function removeMemberRemote(groupId: string, memberId: string, isGuest: boolean) {
  const rows = check(await db().from('group_members').delete().eq('group_id', groupId).eq(isGuest ? 'guest_id' : 'user_id', memberId).select('group_id')) as unknown[];
  if (!rows.length) throw new Error('The server did not allow this. Only the group’s creator can remove members, and only once their balance is zero.');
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

/** PostgREST caps responses (default 1000 rows) — page until exhausted. */
const KEYS: Record<string, string[]> = {
  expense_receipts: ['expense_id'], receipt_item_assignments: ['item_id', 'user_id', 'guest_id'],
  group_members: ['group_id', 'user_id', 'guest_id'], expense_payers: ['expense_id', 'user_id', 'guest_id'], expense_splits: ['expense_id', 'user_id', 'guest_id'],
};
async function fetchAll(table: string): Promise<any[]> {
  const out: any[] = [];
  for (let from = 0; ; from += 1000) {
    let q = db().from(table).select('*');
    for (const k of KEYS[table] ?? ['id']) q = q.order(k); // primary-key order keeps page boundaries stable
    const rows = check(await q.range(from, from + 999)) as any[];
    out.push(...rows);
    if (rows.length < 1000) return out;
  }
}

async function pull() {
  const savesAtStart = settingsSaves;
  const [groups, members, expenses, payers, splits, comments, settlements, activity, guestRows, notifications, payProfiles, receipts, receiptItems, assignments] = await Promise.all(
    ['groups', 'group_members', 'expenses', 'expense_payers', 'expense_splits', 'expense_comments', 'settlements', 'activity', 'guest_profiles', 'notifications', 'payment_profiles',
      'expense_receipts', 'receipt_items', 'receipt_item_assignments'].map(fetchAll),
  );
  const pid = (r: any) => r.user_id ?? r.guest_id; // participant: account or guest

  const byExpense = <T,>(rows: any[], map: (r: any) => T) => {
    const m: Record<string, T[]> = {};
    rows.forEach((r) => (m[r.expense_id] ??= []).push(map(r)));
    return m;
  };
  const P = byExpense(payers, (r) => ({ userId: pid(r), amount: Number(r.amount) }));
  const S = byExpense(splits, (r) => ({ userId: pid(r), amount: Number(r.amount) }));
  const assigned: Record<string, BillItem['assignees']> = {};
  assignments.forEach((a) => (assigned[a.item_id] ??= []).push({ userId: pid(a), weight: Number(a.portion) }));
  const itemsOf: Record<string, BillItem[]> = {};
  [...receiptItems].sort((a, b) => a.position - b.position).forEach((i) => (itemsOf[i.receipt_id] ??= []).push({
    id: i.id, name: i.name, quantity: Number(i.quantity), price: Number(i.total_price), assignees: assigned[i.id] ?? [],
  }));
  const R: Record<string, ItemSplit> = Object.fromEntries(receipts.map((r) => [r.expense_id, {
    merchant: r.merchant || undefined, items: itemsOf[r.expense_id] ?? [], tax: Number(r.tax), serviceCharge: Number(r.service_charge), discount: Number(r.discount),
    allocation: r.allocation, manualExtras: Array.isArray(r.manual_extras) ? r.manual_extras : [],
  }]));
  const C = byExpense<Comment>([...comments].sort((a, b) => a.created_at.localeCompare(b.created_at)), (r) => ({ id: r.id, userId: r.user_id, text: r.text, at: r.created_at }));

  const server = {
    groups: groups.map((g): Group => ({
      id: g.id, name: g.name, emoji: g.emoji, color: g.color, currency: g.currency, simplifyDebts: g.simplify_debts, createdAt: g.created_at, createdBy: g.created_by,
      memberIds: members.filter((m) => m.group_id === g.id).map(pid),
    })),
    expenses: expenses.map((e): Expense => ({
      id: e.id, groupId: e.group_id, description: e.description, category: e.category, amount: Number(e.amount), currency: e.currency,
      originalAmount: Number(e.original_amount), originalCurrency: e.original_currency, exchangeRate: Number(e.exchange_rate),
      payers: P[e.id] ?? [], splits: S[e.id] ?? [], splitMode: e.split_mode, splitInputs: e.split_inputs ?? [], payerInputs: e.payer_inputs?.length ? e.payer_inputs : undefined, itemSplit: e.split_mode === 'items' ? R[e.id] : undefined, date: e.date,
      notes: e.notes ?? '', receiptUri: e.receipt_url, recurring: e.recurring, lastRecurredAt: e.last_recurred_at ?? undefined,
      comments: C[e.id] ?? [], createdBy: e.created_by, deletedAt: e.deleted_at ?? undefined,
    })),
    settlements: settlements.map((x): Settlement => ({
      id: x.id, groupId: x.group_id, fromId: x.from_id ?? x.from_guest_id, toId: x.to_id ?? x.to_guest_id, amount: Number(x.amount), currency: x.currency, method: x.method, date: x.date,
      status: x.status, note: x.note ?? '', createdBy: x.created_by, confirmedAt: x.confirmed_at ?? undefined, rejectedAt: x.rejected_at ?? undefined,
    })),
    notifications: notifications.map((n): AppNotification => ({
      id: n.id, type: n.type, title: n.title, message: n.message, at: n.created_at, readAt: n.read_at ?? undefined, settlementId: n.settlement_id ?? undefined, groupId: n.group_id, expenseId: n.expense_id ?? undefined,
    })),
    activity: activity.map((a): Activity => ({
      id: a.id, type: a.type, text: a.text, at: a.at, userId: a.user_id, groupId: a.group_id, expenseId: a.expense_id ?? undefined, category: a.category ?? undefined,
    })),
  };

  const ids = new Set<string>([...members, ...payers, ...splits, ...activity, ...payProfiles].map((r) => r.user_id).filter(Boolean));
  settlements.forEach((x) => [x.from_id, x.to_id].forEach((id) => id && ids.add(id)));
  const me = useStore.getState().session!.userId;
  ids.add(me); // my own name, picture and settings
  const rows = check(await db().from('profiles').select('id,email,name,color,avatar_path,default_currency,notification_prefs').in('id', [...ids])) as any[];
  const avatarUrls = await signAvatars(rows.map((r) => r.avatar_path).filter(Boolean));
  const profiles = rows.map((r): User => ({ id: r.id, email: r.email, name: r.name, color: r.color, avatar: avatarUrls[r.avatar_path] }));
  const mine = rows.find((r) => r.id === me);
  // Linked guests are tombstones: their rows already point at the account.
  const guests = guestRows.filter((g) => !g.linked_profile_id).map((g): User => ({
    id: g.id, name: g.display_name, email: '', color: colorFor(g.id), guest: { createdBy: g.created_by, note: g.note ?? '' },
  }));
  const paymentProfiles = payProfiles.map((p): PaymentProfile => ({
    userId: p.user_id, providerName: p.provider_name, accountDisplayName: p.account_display_name ?? '', qrUri: p.qr_path ? `storage:${p.qr_path}` : null,
  }));

  // Server wins, except rows still dirty locally (edited during this sync) — see utils/syncMerge.ts.
  const st = useStore.getState();
  const dirty = new Set(st.dirty);
  const merge = <T extends Row>(srv: T[], mine: T[]) => mergeRows(srv, mine, dirty);
  const byDate = <T extends { date: string }>(xs: T[]) => xs.sort((a, b) => b.date.localeCompare(a.date));
  if (mine && !settingsSaving && savesAtStart === settingsSaves) useStore.setState({ defaultCurrency: mine.default_currency, notificationPrefs: parsePrefs(mine.notification_prefs) });
  st.replaceData({
    // Local guests the server doesn't know: keep only those still waiting to push.
    users: [...profiles, ...guests, ...st.users.filter((u) => !profiles.some((p) => p.id === u.id) && !guests.some((g) => g.id === u.id) && (!u.guest || dirty.has(u.id)))],
    notifications: merge(server.notifications, st.notifications).sort((a, b) => b.at.localeCompare(a.at)),
    paymentProfiles,
    groups: merge(server.groups, st.groups),
    expenses: byDate(mergeExpenses(server.expenses, st.expenses, dirty)),
    settlements: byDate(merge(server.settlements, st.settlements)),
    activity: merge(server.activity, st.activity).sort((a, b) => b.at.localeCompare(a.at)),
  });
}

// ---------- Triggers: after local edits (debounced), on app start, on foreground, retry on failure ----------

let timer: ReturnType<typeof setTimeout> | undefined;
export function scheduleSync(delay = 1500) {
  clearTimeout(timer);
  timer = setTimeout(() => {
    const s = useStore.getState();
    if (s.session?.mode === 'demo') s.runRecurring(); // cloud runs it inside doSync, after the pull
    if (s.session?.mode !== 'cloud') return;
    syncNow().catch((e) => {
      console.warn('sync failed, retrying in 30s', e);
      scheduleSync(30000);
    });
  }, delay);
}

useStore.subscribe((s, prev) => {
  if (s.session?.mode === 'cloud' && s.dirty !== prev.dirty && s.dirty.length) scheduleSync();
});
AppState.addEventListener('change', (state) => state === 'active' && scheduleSync(0));
