import type { Activity, AppNotification, NotificationPrefs } from '../types/index.ts';

export const DEFAULT_PREFS: NotificationPrefs = { expenses: true, groups: true, payments: true };

/** Which preference a notification type falls under (mirrors notifications_respect_prefs() in the schema). */
export function prefKey(type: string): keyof NotificationPrefs | null {
  if (type.startsWith('expense')) return 'expenses';
  if (type.startsWith('member')) return 'groups';
  if (type.startsWith('settlement')) return 'payments';
  return null;
}

/** Notifications to list: muted kinds hidden, newest first. */
export const visibleNotifications = (ns: AppNotification[], prefs: NotificationPrefs) =>
  ns.filter((n) => { const k = prefKey(n.type); return !k || prefs[k]; }).sort((a, b) => b.at.localeCompare(a.at));

/** Where tapping a notification goes. Only to things the viewer can open; a removed member gets no link. */
export function notificationHref(n: AppNotification, has: { expense: (id: string) => boolean; group: (id: string) => boolean }): string | null {
  if (n.settlementId) return '/payments';
  if (n.expenseId && n.type !== 'expense_deleted' && has.expense(n.expenseId)) return `/expense/${n.expenseId}`;
  if (n.groupId && n.type !== 'member_removed' && has.group(n.groupId)) return `/group/${n.groupId}`;
  return null;
}

/** Where tapping an activity row goes: the expense, else its group, else Payments for a payment, else the person who did it. */
export function activityHref(a: Activity, me: string, has: { expense: (id: string) => boolean; group: (id: string) => boolean }): string | null {
  if (a.expenseId && a.type !== 'expense_deleted' && has.expense(a.expenseId)) return `/expense/${a.expenseId}`;
  if (a.type === 'settlement') return '/payments';
  if (a.groupId && has.group(a.groupId)) return `/group/${a.groupId}`;
  return a.userId !== me ? `/friend/${a.userId}` : null;
}

/** Validates the profile's stored preferences (untrusted JSON): anything not a boolean falls back to on. */
export function parsePrefs(raw: unknown): NotificationPrefs {
  const o = raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  return { expenses: o.expenses !== false, groups: o.groups !== false, payments: o.payments !== false };
}
