import { create, type StateCreator } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import type { Activity, ActivityType, AppNotification, Currency, Expense, Group, NotificationPrefs, PaymentProfile, Settlement, User } from '@/core/types';
import { buildDemoWorkspace } from '@/demo';
import { uid } from '@/core/ids/id';
import { formatMoney } from '@/core/money/currency';
import { anchorDayOf, nextOccurrence, occurrenceId, occurrenceOf } from '@/core/recurrence/recurrence';
import { initialStatus, respond } from '@/core/settlements/settlements';
import { linkGuestLocally } from '@/core/people/guestLink';
import { DEFAULT_PREFS } from '@/core/notifications/notifications';
import type { Imported } from '@/core/sharing/backupImport';

export interface Session { userId: string; mode: 'demo' | 'cloud' }

export interface Data {
  users: User[];
  groups: Group[];
  expenses: Expense[];
  settlements: Settlement[];
  activity: Activity[];
  notifications: AppNotification[];
  paymentProfiles: PaymentProfile[];
}

interface State extends Data {
  session: Session | null;
  defaultCurrency: Currency;
  notificationPrefs: NotificationPrefs;
  /** Appearance on this device: follow the system, or always light / dark. Kept across sign-outs. */
  theme: 'system' | 'light' | 'dark';
  /** Friends removed from the Friends list on this device (only allowed when settled up). */
  hiddenFriendIds: string[];
  lastSyncedAt: string | null;
  hydrated: boolean;
  /** Cloud sync status, not persisted. 'error' = last attempt failed (offline, etc.). */
  syncState: 'idle' | 'syncing' | 'error';
  /** ids of rows changed locally since the last successful cloud sync */
  dirty: string[];

  loginDemo(): void;
  startSession(session: Session, data: Partial<Data>): void;
  logout(): void;
  replaceData(data: Partial<Data>): void;
  setDefaultCurrency(c: Currency): void;
  setNotificationPrefs(p: NotificationPrefs): void;
  setTheme(t: 'system' | 'light' | 'dark'): void;
  /** Your own name / picture (cloud: after the server accepted it). */
  updateProfile(patch: Partial<Pick<User, 'name' | 'avatar'>>): void;
  markSynced(): void;
  clearDirty(ids: string[]): void;

  addFriend(u: Omit<User, 'id'> & { id?: string }): User;
  /** A person without an account. Always a new, separate person: same-named people are never merged. */
  addGuest(name: string, note: string): User;
  /** Move every reference from a guest to a registered account (after explicit confirmation). */
  linkGuest(guestId: string, profileId: string): void;
  addGroup(g: Pick<Group, 'name' | 'emoji' | 'memberIds' | 'currency' | 'photo'>): Group;
  updateGroup(id: string, patch: Partial<Group>): void;
  addMembers(groupId: string, ids: string[]): void;
  /** Local half of removing a member (cloud: removeMemberRemote() deletes on the server first). */
  removeMember(groupId: string, id: string): void;
  /** Undoes removeMember() when the server refuses it: membership comes back and the unsent activity entry is dropped. */
  restoreMember(groupId: string, id: string, prev: Pick<Group, 'memberIds' | 'pendingMemberIds'>): void;
  removeFriend(id: string): void;
  saveExpense(e: Expense, opts?: { fromReceipt?: boolean }): void;
  deleteExpense(id: string): void;
  addComment(expenseId: string, text: string): void;
  addSettlement(s: Pick<Settlement, 'groupId' | 'fromId' | 'toId' | 'amount' | 'currency' | 'method' | 'note'>): Settlement;
  /** Recipient confirms (accept) or rejects a pending payment. */
  respondSettlement(id: string, accept: boolean): void;
  markNotificationsRead(ids: string[]): void;
  setPaymentProfile(userId: string, p: PaymentProfile | null): void;
  logReminder(friendId: string): void;
  runRecurring(): void;
  /** Add a backup made in another account (core/sharing/backupImport), queued for sync like any change. */
  importRows(rows: Imported): void;
}

const empty: Data = { users: [], groups: [], expenses: [], settlements: [], activity: [], notifications: [], paymentProfiles: [] };
// Avatar colours only. No reds or greens: those mean owe/owed.
export const COLORS = ['#DB2777', '#2563EB', '#9333EA', '#EA580C', '#0891B2', '#4F46E5'];
const now = () => new Date().toISOString();

/**
 * React hydrates a pre-rendered web page against the store's starting state. The web has already read the saved
 * data by then, so it hydrates against that instead: a signed-out visitor's page then matches the pre-render.
 */
const hydrateFromSaved = <T,>(creator: StateCreator<T, [], [['zustand/persist', unknown]]>): StateCreator<T, [], [['zustand/persist', unknown]]> =>
  (set, get, api) => {
    const state = creator(set, get, api);
    if (Platform.OS === 'web' && typeof window !== 'undefined') api.getInitialState = api.getState;
    return state;
  };

export const useStore = create<State>()(
  hydrateFromSaved(persist(
    (set, get) => {
      const me = () => get().session!.userId;
      const touch = (...ids: string[]) => set((s) => ({ dirty: [...new Set([...s.dirty, ...ids])] }));
      /** Activity text uses @{userId} tokens; the UI renders them as "You" or a first name per viewer. */
      const log = (type: ActivityType, text: string, extra: Partial<Activity> = {}) => {
        const a: Activity = { id: uid(), type, text, at: now(), userId: me(), groupId: null, ...extra };
        set((s) => ({ activity: [a, ...s.activity] }));
        touch(a.id);
      };
      const ME = () => `@{${me()}}`;
      const groupSuffix = (groupId: string | null) => {
        const g = get().groups.find((x) => x.id === groupId);
        return g ? ` in ${g.name}` : '';
      };

      return {
        ...empty,
        session: null,
        defaultCurrency: 'NPR',
        notificationPrefs: DEFAULT_PREFS,
        theme: 'system',
        hiddenFriendIds: [],
        lastSyncedAt: null,
        hydrated: Platform.OS === 'web' && typeof window === 'undefined', // the web build's pre-rendered pages: nothing to load, render signed out
        syncState: 'idle',
        dirty: [],

        loginDemo() {
          const { meId, ...data } = buildDemoWorkspace();
          set({ ...data, session: { userId: meId, mode: 'demo' }, defaultCurrency: 'NPR', notificationPrefs: DEFAULT_PREFS, hiddenFriendIds: [] });
        },
        startSession(session, data) {
          set({ ...empty, ...data, session, dirty: [], hiddenFriendIds: [], notificationPrefs: DEFAULT_PREFS });
        },
        logout() {
          set({ ...empty, session: null, lastSyncedAt: null, dirty: [], hiddenFriendIds: [], notificationPrefs: DEFAULT_PREFS });
        },
        replaceData(data) {
          set(data);
        },
        setDefaultCurrency(defaultCurrency) {
          set({ defaultCurrency });
        },
        setNotificationPrefs(notificationPrefs) {
          set({ notificationPrefs });
        },
        setTheme(theme) {
          set({ theme });
        },
        updateProfile(patch) {
          set((s) => ({ users: s.users.map((u) => (u.id === me() ? { ...u, ...patch } : u)) }));
        },
        markSynced() {
          set({ lastSyncedAt: now() });
        },
        clearDirty(ids) {
          set((s) => ({ dirty: s.dirty.filter((d) => !ids.includes(d)) }));
        },

        addFriend(u) {
          const existing = get().users.find((x) => x.email.toLowerCase() === u.email.toLowerCase());
          if (existing) {
            set((s) => ({ hiddenFriendIds: s.hiddenFriendIds.filter((h) => h !== existing.id) })); // re-adding a removed friend
            return existing;
          }
          const user: User = { ...u, id: u.id ?? uid(), color: u.color || COLORS[get().users.length % COLORS.length] };
          set((s) => ({ users: [...s.users, user] }));
          return user;
        },
        addGuest(name, note) {
          const id = uid();
          const user: User = { id, name: name.trim(), email: '', color: COLORS[parseInt(id.slice(0, 2), 16) % COLORS.length], guest: { createdBy: me(), note: note.trim() } };
          set((s) => ({ users: [...s.users, user] }));
          touch(id);
          return user;
        },
        linkGuest(guestId, profileId) {
          const s = get();
          const r = linkGuestLocally(s, guestId, profileId);
          // Not marked dirty: in cloud mode link_guest() already moved the server rows; rows still waiting to push now carry the account id.
          set({ groups: r.groups, expenses: r.expenses, settlements: r.settlements, activity: r.activity, users: s.users.filter((u) => u.id !== guestId) });
        },
        addGroup(g) {
          const group: Group = { ...g, pendingMemberIds: g.memberIds, id: uid(), color: COLORS[get().groups.length % COLORS.length], simplifyDebts: true, createdAt: now(), createdBy: me() };
          set((s) => ({ groups: [group, ...s.groups] }));
          touch(group.id);
          log('group_created', `${ME()} created the group "${group.name}"`, { groupId: group.id });
          return group;
        },
        updateGroup(id, patch) {
          set((s) => ({ groups: s.groups.map((g) => (g.id === id ? { ...g, ...patch } : g)) }));
          touch(id);
          if ('simplifyDebts' in patch) log('group_updated', `${ME()} turned ${patch.simplifyDebts ? 'on' : 'off'} Simplify Debts${groupSuffix(id)}`, { groupId: id });
        },
        addMembers(groupId, ids) {
          const g = get().groups.find((x) => x.id === groupId);
          const added = ids.filter((id) => g && !g.memberIds.includes(id));
          if (!g || !added.length) return;
          set((s) => ({ groups: s.groups.map((x) => (x.id === groupId ? { ...x, memberIds: [...x.memberIds, ...added], pendingMemberIds: [...(x.pendingMemberIds ?? []), ...added] } : x)) }));
          touch(groupId);
          added.forEach((id) => log('member_added', `${ME()} added @{${id}} to "${g.name}"`, { groupId }));
        },
        removeMember(groupId, id) {
          const g = get().groups.find((x) => x.id === groupId);
          if (!g?.memberIds.includes(id)) return;
          // Not marked dirty: the group push only adds members; the server row is deleted by removeMemberRemote().
          set((s) => ({ groups: s.groups.map((x) => (x.id === groupId ? { ...x, memberIds: x.memberIds.filter((m) => m !== id), pendingMemberIds: x.pendingMemberIds?.filter((m) => m !== id) } : x)) }));
          log('member_removed', `${ME()} removed @{${id}} from "${g.name}"`, { groupId });
        },
        restoreMember(groupId, id, prev) {
          set((s) => {
            const a = s.activity.find((x) => x.type === 'member_removed' && x.groupId === groupId && x.text.includes(`@{${id}}`) && s.dirty.includes(x.id));
            return {
              groups: s.groups.map((x) => (x.id === groupId ? { ...x, memberIds: prev.memberIds, pendingMemberIds: prev.pendingMemberIds } : x)),
              activity: a ? s.activity.filter((x) => x !== a) : s.activity,
              dirty: a ? s.dirty.filter((d) => d !== a.id) : s.dirty,
            };
          });
        },
        removeFriend(id) {
          set((s) => ({ hiddenFriendIds: [...new Set([...s.hiddenFriendIds, id])] }));
        },
        saveExpense(e, opts = {}) {
          const isEdit = get().expenses.some((x) => x.id === e.id);
          set((s) => ({ expenses: isEdit ? s.expenses.map((x) => (x.id === e.id ? e : x)) : [e, ...s.expenses] }));
          touch(e.id);
          const how = !isEdit && opts.fromReceipt ? ' from a scanned receipt' : '';
          log(isEdit ? 'expense_updated' : 'expense_created', `${ME()} ${isEdit ? 'updated' : 'added'} "${e.description}"${how}${groupSuffix(e.groupId)}`, {
            groupId: e.groupId, expenseId: e.id, category: e.category,
          });
        },
        deleteExpense(id) {
          const e = get().expenses.find((x) => x.id === id);
          if (!e) return;
          set((s) => ({ expenses: s.expenses.map((x) => (x.id === id ? { ...x, deletedAt: now() } : x)) }));
          touch(id);
          log('expense_deleted', `${ME()} deleted "${e.description}"${groupSuffix(e.groupId)}`, { groupId: e.groupId, expenseId: id, category: e.category });
        },
        addComment(expenseId, text) {
          const e = get().expenses.find((x) => x.id === expenseId);
          if (!e || !text.trim()) return;
          const c = { id: uid(), userId: me(), text: text.trim(), at: now() };
          set((s) => ({ expenses: s.expenses.map((x) => (x.id === expenseId ? { ...x, comments: [...x.comments, c] } : x)) }));
          touch(c.id); // comment-only push: never re-saves (and clobbers) the expense itself
          log('comment_added', `${ME()} commented on "${e.description}": ${c.text}`, { groupId: e.groupId, expenseId, category: e.category });
        },
        addSettlement(s) {
          const toIsGuest = !!get().users.find((u) => u.id === s.toId)?.guest;
          const status = initialStatus(me(), s.toId, toIsGuest);
          const at = now();
          const st: Settlement = { ...s, note: s.note?.trim() ?? '', id: uid(), date: at, status, createdBy: me(), confirmedAt: status === 'confirmed' ? at : undefined };
          set((x) => ({ settlements: [st, ...x.settlements] }));
          touch(st.id);
          const verb = status === 'pending' ? 'reported paying' : 'paid';
          log('settlement', `@{${s.fromId}} ${verb} @{${s.toId}} ${formatMoney(s.amount, s.currency)} via ${s.method}${groupSuffix(s.groupId)}`, { groupId: s.groupId });
          return st;
        },
        respondSettlement(id, accept) {
          const old = get().settlements.find((x) => x.id === id);
          if (!old) return;
          const st = respond(old, me(), accept, now()); // throws unless I'm the recipient of a pending payment
          set((x) => ({ settlements: x.settlements.map((y) => (y.id === id ? st : y)) }));
          touch(id);
          log('settlement', `${ME()} ${accept ? 'confirmed' : 'rejected'} a payment of ${formatMoney(st.amount, st.currency)} from @{${st.fromId}}${groupSuffix(st.groupId)}`, { groupId: st.groupId });
        },
        markNotificationsRead(ids) {
          const at = now();
          const todo = get().notifications.filter((n) => ids.includes(n.id) && !n.readAt).map((n) => n.id);
          if (!todo.length) return;
          set((s) => ({ notifications: s.notifications.map((n) => (todo.includes(n.id) ? { ...n, readAt: at } : n)) }));
          touch(...todo);
        },
        setPaymentProfile(userId, p) {
          set((s) => ({ paymentProfiles: [...s.paymentProfiles.filter((x) => x.userId !== userId), ...(p ? [p] : [])] }));
        },
        importRows(r) {
          set((s) => ({
            users: [...s.users, ...r.guests],
            groups: [...r.groups, ...s.groups],
            expenses: [...r.expenses, ...s.expenses].sort((a, b) => b.date.localeCompare(a.date)),
            settlements: [...r.settlements, ...s.settlements],
          }));
          touch(...r.guests.map((x) => x.id), ...r.groups.map((x) => x.id), ...r.expenses.map((x) => x.id), ...r.settlements.map((x) => x.id));
          log('group_updated', `${ME()} imported a backup: ${r.groups.length} group${r.groups.length === 1 ? '' : 's'}, ${r.expenses.length} expense${r.expenses.length === 1 ? '' : 's'} and ${r.settlements.length} payment${r.settlements.length === 1 ? '' : 's'}`);
        },
        logReminder(friendId) {
          log('reminder', `${ME()} sent a reminder to @{${friendId}}`);
        },
        runRecurring() {
          // Materialise any due occurrences of weekly/monthly expenses (catches up if the app was closed).
          const due: Expense[] = [];
          const templates: string[] = [];
          const existing = new Set(get().expenses.map((x) => x.id));
          const expenses = get().expenses.map((e) => {
            // Only the creator's devices generate occurrences; other members receive them via sync.
            if (e.recurring === 'none' || e.deletedAt || e.createdBy !== me()) return e;
            const before = due.length;
            const anchorDay = anchorDayOf(e.date);
            let last = e.lastRecurredAt ?? e.date;
            for (let n = nextOccurrence(last, e.recurring, anchorDay); n <= now() && due.length < 100; n = nextOccurrence(last, e.recurring, anchorDay)) {
              const id = occurrenceId(e.id, n);
              if (!existing.has(id)) due.push(occurrenceOf(e, n));
              last = n;
            }
            if (due.length > before) templates.push(e.id);
            return { ...e, lastRecurredAt: last };
          });
          if (!due.length) return;
          set({ expenses: [...due, ...expenses] });
          touch(...due.map((d) => d.id), ...templates);
          due.forEach((d) => log('expense_created', `Recurring "${d.description}" was added${groupSuffix(d.groupId)}`, { groupId: d.groupId, expenseId: d.id, category: d.category }));
        },
      };
    },
    {
      // The app's name before it became fracX. Kept: a new key would sign everyone out and drop unsynced changes.
      name: 'splitease-v1',
      // The web reads localStorage directly (the same keys AsyncStorage used there), so saved data is in place on the
      // first render and it matches the pre-rendered page. No window: the web build's page pre-render, nothing stored.
      storage: createJSONStorage(() => (Platform.OS === 'web' ? window.localStorage : AsyncStorage)),
      partialize: ({ hydrated, syncState, ...rest }) => rest,
      // NPR only for now: a display currency saved by an older build is reset.
      merge: (saved, current) => ({ ...current, ...(saved as Partial<State>), hydrated: true, defaultCurrency: 'NPR' }),
      // Storage that can't be read still opens the app (the web reads it during create, before useStore exists).
      onRehydrateStorage: () => (_, error) => { if (error) setTimeout(() => useStore.setState({ hydrated: true })); },
    },
  )),
);

export const useMe = () => useStore((s) => s.session?.userId ?? '');
export const useUser = (id: string) => useStore((s) => s.users.find((u) => u.id === id));

/**
 * A cloud account's very first pull: 'loading' while on its way (lists show a skeleton), 'failed' if it
 * couldn't reach the server (lists say so and offer a retry, instead of a misleading empty state).
 */
export const useFirstLoad = () =>
  useStore((s) => (s.session?.mode === 'cloud' && !s.lastSyncedAt ? (s.syncState === 'error' ? 'failed' : 'loading') : null));
