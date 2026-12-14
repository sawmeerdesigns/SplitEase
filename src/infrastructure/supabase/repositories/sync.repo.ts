import { expenseNeeds, followParents, isRejection, membersToPush, mergeExpenses, mergeRows, settlementNeeds } from '@/core/sync/syncMerge';
import { pushStatus } from '@/core/settlements/settlements';
// eslint-disable-next-line import/no-restricted-paths -- follow-up: repository shows UI notices (notify); return results or emit an event instead
import { notify } from '@/shared/components/ui';
import { COLORS, useStore, type Data } from '@/store';
import { parsePrefs } from '@/core/notifications/notifications';
import type { Activity, AppNotification, BillItem, Comment, Currency, Expense, Group, ItemSplit, NotificationPrefs, PaymentProfile, Settlement, User } from '@/core/types';
import { db, check, notAPhoto, photoUpload } from './db';
import { pushExpense } from './expenses.repo';
import { pushGroupPhoto, signUrls } from './storage.repo';
import { scheduleSync } from '@/infrastructure/sync/sync';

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
export const colorFor = (id: string) => COLORS[parseInt(id.slice(0, 2), 16) % COLORS.length]; // stable per person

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
  await pull(rejected.size > 0); // a refused change must roll back even though the server didn't change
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
        ...(g.photo === null && { photo_path: null }), // otherwise untouched here: a stale copy never clears someone else's photo
      }, { onConflict: 'id' }));
      const { users, guestIds } = membersToPush(g, (id) => guests.has(id));
      if (users.length) check(await db().from('group_members').upsert(users.map((user_id) => ({ group_id: g.id, user_id })), { onConflict: 'group_id,user_id', ignoreDuplicates: true }));
      if (guestIds.length) check(await db().from('group_members').upsert(guestIds.map((guest_id) => ({ group_id: g.id, guest_id })), { onConflict: 'group_id,guest_id', ignoreDuplicates: true }));
      await pushGroupPhoto(g.id, g.photo).catch((err) => {
        if (!isRejection(err)) throw err; // offline: retry the whole group later
        // The photo was refused (type, size): never let that roll back the group itself.
        notify('Group photo not saved', `"${g.name}" keeps its icon: ${err?.message ?? err}`);
      });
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


// ---------- Account (online actions: they need the server's answer right away) ----------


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
  const opts = await photoUpload(blob);
  if (!opts) throw notAPhoto();
  check(await db().storage.from('avatars').upload(path, blob, opts));
  check(await db().from('profiles').update({ avatar_path: path }).eq('id', me));
  return (await signUrls('avatars', [path]))[path];
}

/** PostgREST caps responses (default 1000 rows) — page until exhausted. */
const KEYS: Record<string, string[]> = {
  expense_receipts: ['expense_id'], receipt_item_assignments: ['item_id', 'user_id', 'guest_id'],
  group_members: ['group_id', 'user_id', 'guest_id'], expense_payers: ['expense_id', 'user_id', 'guest_id'], expense_splits: ['expense_id', 'user_id', 'guest_id'],
};
/** Only the columns the app reads (pull below), so columns it doesn't use never cost a download. */
const COLS: Record<string, string> = {
  groups: 'id,name,emoji,color,currency,simplify_debts,created_at,created_by,photo_path',
  group_members: 'group_id,user_id,guest_id',
  expenses: 'id,group_id,description,category,amount,currency,original_amount,original_currency,exchange_rate,split_mode,split_inputs,payer_inputs,date,notes,receipt_url,recurring,last_recurred_at,created_by,deleted_at',
  expense_payers: 'expense_id,user_id,guest_id,amount',
  expense_splits: 'expense_id,user_id,guest_id,amount',
  expense_comments: 'id,expense_id,user_id,text,created_at',
  settlements: 'id,group_id,from_id,from_guest_id,to_id,to_guest_id,amount,currency,method,date,status,note,created_by,confirmed_at,rejected_at',
  activity: 'id,type,text,at,user_id,group_id,expense_id,category',
  guest_profiles: 'id,display_name,created_by,note,linked_profile_id',
  notifications: 'id,type,title,message,created_at,read_at,settlement_id,group_id,expense_id',
  payment_profiles: 'user_id,provider_name,account_display_name,qr_path',
  expense_receipts: 'expense_id,merchant,tax,service_charge,discount,allocation,manual_extras',
  receipt_items: 'id,receipt_id,name,quantity,total_price,position',
  receipt_item_assignments: 'item_id,user_id,guest_id,portion',
};
async function fetchAll(table: string): Promise<any[]> {
  const out: any[] = [];
  for (let from = 0; ; from += 1000) {
    let q = db().from(table).select(COLS[table]);
    for (const k of KEYS[table] ?? ['id']) q = q.order(k); // primary-key order keeps page boundaries stable
    const rows = check(await q.range(from, from + 999)) as any[];
    out.push(...rows);
    if (rows.length < 1000) return out;
  }
}

/**
 * The fingerprint of the last full pull. When the server's is the same, nothing anyone can see has changed, so
 * the full download is skipped. A pull older than FRESH_MS always runs, because group photo links last an hour.
 */
let lastPull: { user: string; print: string; at: number } | null = null;
const FRESH_MS = 40 * 60 * 1000;

async function pull(force = false) {
  const savesAtStart = settingsSaves;
  const state = useStore.getState();
  const user = state.session!.userId;
  // Fails soft: no fingerprint (an older server, a hiccup) means a full pull, as before.
  const print = await db().rpc('sync_fingerprint').then((r) => check(r) as string | null, () => null);
  if (!force && print && state.lastSyncedAt && lastPull?.user === user && lastPull.print === print && Date.now() - lastPull.at < FRESH_MS) return;
  const [groups, members, expenses, payers, splits, comments, settlements, activity, guestRows, notifications, payProfiles, receipts, receiptItems, assignments] = await Promise.all(
    ['groups', 'group_members', 'expenses', 'expense_payers', 'expense_splits', 'expense_comments', 'settlements', 'activity', 'guest_profiles', 'notifications', 'payment_profiles',
      'expense_receipts', 'receipt_items', 'receipt_item_assignments'].map(fetchAll),
  );
  const pid = (r: any) => r.user_id ?? r.guest_id; // participant: account or guest
  // Everyone this data mentions: their names and pictures come in the same round trip as the group photo links.
  const ids = new Set<string>([...members, ...payers, ...splits, ...activity, ...payProfiles].map((r) => r.user_id).filter(Boolean));
  settlements.forEach((x) => [x.from_id, x.to_id].forEach((id) => id && ids.add(id)));
  const me = useStore.getState().session!.userId;
  ids.add(me); // my own name, picture and settings
  const [groupPhotos, rows] = await Promise.all([
    signUrls('group-photos', groups.map((g) => g.photo_path).filter(Boolean)),
    db().from('profiles').select('id,email,name,color,avatar_path,default_currency,notification_prefs').in('id', [...ids]).then((r) => check(r) as any[]),
  ]);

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
      id: g.id, name: g.name, emoji: g.emoji, color: g.color, currency: g.currency, simplifyDebts: g.simplify_debts, createdAt: g.created_at, createdBy: g.created_by, photo: groupPhotos[g.photo_path],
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

  const avatarUrls = await signUrls('avatars', rows.map((r) => r.avatar_path).filter(Boolean));
  const profiles = rows.map((r): User => ({ id: r.id, email: r.email, name: r.name, color: r.color, avatar: avatarUrls[r.avatar_path] }));
  const mine = rows.find((r) => r.id === me);
  // Linked guests are tombstones: their rows already point at the account.
  const guests = guestRows.filter((g) => !g.linked_profile_id).map((g): User => ({
    id: g.id, name: g.display_name, email: '', color: colorFor(g.id), guest: { createdBy: g.created_by, note: g.note ?? '' },
  }));
  const paymentProfiles = payProfiles.map((p): PaymentProfile => ({
    userId: p.user_id, providerName: p.provider_name, accountDisplayName: p.account_display_name ?? '', qrUri: p.qr_path ? `storage:${p.qr_path}` : null,
  }));

  // Server wins, except rows still dirty locally (edited during this sync) — see core/sync/syncMerge.ts.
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
  lastPull = print ? { user, print, at: Date.now() } : null;
}
