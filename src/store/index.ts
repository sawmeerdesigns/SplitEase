import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Activity, ActivityType, Currency, Expense, Group, Settlement, User } from '../types';
import { buildDemoWorkspace } from './demoData';
import { uid } from '../utils/id';
import { formatMoney } from '../utils/currency';
import { anchorDayOf, nextOccurrence, occurrenceId } from '../utils/recurrence';

export interface Session { userId: string; mode: 'demo' | 'cloud' }

export interface Data {
  users: User[];
  groups: Group[];
  expenses: Expense[];
  settlements: Settlement[];
  activity: Activity[];
}

interface State extends Data {
  session: Session | null;
  defaultCurrency: Currency;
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
  markSynced(): void;
  clearDirty(ids: string[]): void;

  addFriend(u: Omit<User, 'id'> & { id?: string }): User;
  addGroup(g: Pick<Group, 'name' | 'emoji' | 'memberIds' | 'currency'>): Group;
  updateGroup(id: string, patch: Partial<Group>): void;
  saveExpense(e: Expense): void;
  deleteExpense(id: string): void;
  addComment(expenseId: string, text: string): void;
  addSettlement(s: Omit<Settlement, 'id' | 'date'>): void;
  logReminder(friendId: string): void;
  runRecurring(): void;
}

const empty: Data = { users: [], groups: [], expenses: [], settlements: [], activity: [] };
// Avatar colours only. No reds or greens: those mean owe/owed.
export const COLORS = ['#DB2777', '#2563EB', '#9333EA', '#EA580C', '#0891B2', '#4F46E5'];
const now = () => new Date().toISOString();

export const useStore = create<State>()(
  persist(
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
        lastSyncedAt: null,
        hydrated: false,
        syncState: 'idle',
        dirty: [],

        loginDemo() {
          const { meId, ...data } = buildDemoWorkspace();
          set({ ...data, session: { userId: meId, mode: 'demo' }, defaultCurrency: 'NPR' });
        },
        startSession(session, data) {
          set({ ...empty, ...data, session, dirty: [] });
        },
        logout() {
          set({ ...empty, session: null, lastSyncedAt: null, dirty: [] });
        },
        replaceData(data) {
          set(data);
        },
        setDefaultCurrency(defaultCurrency) {
          set({ defaultCurrency });
        },
        markSynced() {
          set({ lastSyncedAt: now() });
        },
        clearDirty(ids) {
          set((s) => ({ dirty: s.dirty.filter((d) => !ids.includes(d)) }));
        },

        addFriend(u) {
          const existing = get().users.find((x) => x.email.toLowerCase() === u.email.toLowerCase());
          if (existing) return existing;
          const user: User = { ...u, id: u.id ?? uid(), color: u.color || COLORS[get().users.length % COLORS.length] };
          set((s) => ({ users: [...s.users, user] }));
          return user;
        },
        addGroup(g) {
          const group: Group = { ...g, id: uid(), color: COLORS[get().groups.length % COLORS.length], simplifyDebts: true, createdAt: now() };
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
        saveExpense(e) {
          const isEdit = get().expenses.some((x) => x.id === e.id);
          set((s) => ({ expenses: isEdit ? s.expenses.map((x) => (x.id === e.id ? e : x)) : [e, ...s.expenses] }));
          touch(e.id);
          log(isEdit ? 'expense_updated' : 'expense_created', `${ME()} ${isEdit ? 'updated' : 'added'} "${e.description}"${groupSuffix(e.groupId)}`, {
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
          const st: Settlement = { ...s, id: uid(), date: now() };
          set((x) => ({ settlements: [st, ...x.settlements] }));
          touch(st.id);
          log('settlement', `@{${s.fromId}} paid @{${s.toId}} ${formatMoney(s.amount, s.currency)} via ${s.method}${groupSuffix(s.groupId)}`, { groupId: s.groupId });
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
              if (!existing.has(id)) due.push({ ...e, id, date: n, recurring: 'none', lastRecurredAt: undefined, comments: [] });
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
      name: 'splitease-v1',
      storage: createJSONStorage(() => AsyncStorage),
      partialize: ({ hydrated, syncState, ...rest }) => rest,
      onRehydrateStorage: () => () => useStore.setState({ hydrated: true }),
    },
  ),
);

export const useMe = () => useStore((s) => s.session?.userId ?? '');
export const useUser = (id: string) => useStore((s) => s.users.find((u) => u.id === id));

/**
 * A cloud account's very first pull: 'loading' while on its way (lists show a skeleton), 'failed' if it
 * couldn't reach the server (lists say so and offer a retry, instead of a misleading empty state).
 */
export const useFirstLoad = () =>
  useStore((s) => (s.session?.mode === 'cloud' && !s.lastSyncedAt ? (s.syncState === 'error' ? 'failed' : 'loading') : null));
