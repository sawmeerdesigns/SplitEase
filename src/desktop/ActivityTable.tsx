// Adapted from BoardUI (MIT), components/application/data-table/data-table.tsx (toolbar + table). See ./LICENSE-BoardUI.
import type { MouseEvent } from 'react';
import { router } from 'expo-router';
import { useMe, useStore } from '@/store';
import { formatMoney } from '@/core/money/currency';
import { CATEGORIES } from '@/core/categories/categories';
import { activityHref, visibleNotifications } from '@/core/notifications/notifications';
import { canRespond } from '@/core/settlements/settlements';
import { Icon } from '@/shared/components/icons';
import { Avatar, Empty, relDate } from '@/shared/components/ui';
import { DATES, ICON, renderActivity } from '@/features/activity';
import type { Activity, Category } from '@/core/types';
import { DataTable, Select, type Col } from './DataTable';
import { FOCUS } from './Sidebar';

export interface ActivityFilters {
  q: string; setQ: (q: string) => void;
  groupId: string | null; setGroupId: (id: string | null) => void;
  category: Category | null; setCategory: (c: Category | null) => void;
  days: number; pickDays: (d: number) => void;
  filtered: boolean; clear: () => void;
}

const opens = (a: Activity) => !!a.expenseId && a.type !== 'expense_deleted';

/** Desktop Activity: the inbox links, the same filters as a toolbar, and the feed as a sortable table. */
export function ActivityTable({ items, total, f }: { items: Activity[]; total: number; f: ActivityFilters }) {
  const me = useMe();
  const { users, groups, expenses } = useStore();
  const hrefOf = (a: Activity) => activityHref(a, me, { expense: (id) => expenses.some((x) => x.id === id && !x.deletedAt), group: (id) => groups.some((g) => g.id === id) });
  const columns: Col<Activity>[] = [
    {
      id: 'what', label: 'Activity', rowHeader: true,
      cell: (a) => {
        const badge = a.category && a.type.startsWith('expense') ? CATEGORIES[a.category].icon : ICON[a.type];
        return (
          <div className="flex items-center gap-3">
            <span className="relative shrink-0">
              <Avatar user={users.find((u) => u.id === a.userId)} size={32} />
              <span className="absolute -bottom-1 -right-1 flex h-4 w-4 items-center justify-center rounded-full border-2 border-surface bg-surface-2">
                <Icon name={badge} size={9} color="#faf9f7" />
              </span>
            </span>
            <span className={a.type === 'expense_deleted' ? 'line-through' : ''}>{renderActivity(a.text, me, users)}</span>
          </div>
        );
      },
    },
    {
      id: 'you', label: 'You', className: 'w-[220px]',
      cell: (a) => {
        const e = opens(a) ? expenses.find((x) => x.id === a.expenseId && !x.deletedAt) : undefined;
        if (!e || a.type === 'comment_added') return null;
        const net = (e.payers.find((p) => p.userId === me)?.amount ?? 0) - (e.splits.find((x) => x.userId === me)?.amount ?? 0);
        return (
          <span className={`font-medium ${net > 0 ? 'text-owed' : net < 0 ? 'text-owe' : 'text-muted'}`}>
            {net > 0 ? `You get back ${formatMoney(net, e.currency)}` : net < 0 ? `You owe ${formatMoney(-net, e.currency)}` : 'You don’t owe anything'}
          </span>
        );
      },
    },
    {
      id: 'at', label: 'When', end: true, className: 'w-[170px] whitespace-nowrap text-muted', sort: (a, b) => a.at.localeCompare(b.at),
      cell: (a) => `${relDate(a.at)}, ${new Date(a.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`,
    },
  ];

  const toolbar = total ? (
    <>
      <input
        type="search"
        value={f.q}
        onChange={(e) => f.setQ(e.target.value)}
        placeholder="Filter activity"
        aria-label="Filter activity"
        className="h-9 w-48 rounded-lg border border-line bg-surface px-3 text-sm text-ink outline-none placeholder:text-muted focus:border-brand focus:ring-2 focus:ring-brand/25"
      />
      <Select label="Group" value={f.groupId ?? ''} onChange={(v) => f.setGroupId(v || null)} options={[{ value: '', label: 'All groups' }, ...groups.map((g) => ({ value: g.id, label: g.name }))]} />
      <Select<string> label="Category" value={f.category ?? ''} onChange={(v) => f.setCategory((v || null) as Category | null)} options={[{ value: '', label: 'All categories' }, ...(Object.keys(CATEGORIES) as Category[]).map((c) => ({ value: c, label: CATEGORIES[c].label }))]} />
      <Select label="Dates" value={String(f.days)} onChange={(v) => f.pickDays(Number(v))} options={DATES.map((d) => ({ value: String(d.days), label: d.label }))} />
      {f.filtered && (
        <button type="button" onClick={f.clear} className={`h-9 cursor-pointer rounded-lg px-3 text-sm font-medium text-brand transition-colors hover:bg-surface-2 ${FOCUS}`}>Clear</button>
      )}
    </>
  ) : null;

  return (
    <div className="flex-1 overflow-y-auto p-6">
      <Inbox />
      <DataTable
        label="Activity"
        title={total ? `${items.length} of ${total} entries` : undefined}
        toolbar={toolbar}
        columns={columns}
        rows={items}
        initialSort={{ column: 'at', direction: 'descending' }}
        onOpen={(a) => { const href = hrefOf(a); if (href) router.push(href as never); }}
        canOpen={(a) => !!hrefOf(a)}
        empty={f.filtered ? (
          <Empty icon="search" title="No luck there" body="Nothing here matches these filters. Try widening the dates or clearing a filter" action={{ label: 'Clear filters', onPress: f.clear }} />
        ) : (
          <Empty icon="time" title="Quiet so far" body="Expenses, edits and payments from you and your friends will appear here" action={{ label: 'Add an expense', onPress: () => router.push('/expense/add') }} />
        )}
      />
    </div>
  );
}

/** Same two shortcuts as the mobile inbox: notifications and payments to confirm. */
function Inbox() {
  const me = useMe();
  const { notifications, notificationPrefs, settlements } = useStore();
  const unread = visibleNotifications(notifications, notificationPrefs).filter((n) => !n.readAt).length;
  const toConfirm = settlements.filter((s) => canRespond(me, s)).length;
  const link = (icon: string, title: string, sub: string, hot: boolean, href: '/payments' | '/notifications') => (
    <a
      href={href}
      onClick={(e: MouseEvent) => { if (e.button === 0 && !e.metaKey && !e.ctrlKey) { e.preventDefault(); router.push(href); } }}
      className={`flex flex-1 items-center gap-3 rounded-xl bg-surface p-3 transition-colors hover:bg-surface-2 ${FOCUS}`}
    >
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-surface-2"><Icon name={icon} size={20} color="#faf9f7" /></span>
      <span className="flex-1">
        <span className="block text-sm font-medium text-ink">{title}</span>
        <span className={`block text-xs ${hot ? 'text-brand' : 'text-muted'}`}>{sub}</span>
      </span>
      <Icon name="chevron-forward" size={16} />
    </a>
  );
  return (
    <div className="mb-4 flex gap-3">
      {link('notifications', 'Notifications', unread ? `${unread} unread` : 'You’re all caught up', unread > 0, '/notifications')}
      {link('cash', 'Payments', toConfirm ? `${toConfirm} waiting for you to confirm` : 'Pending and past payments', toConfirm > 0, '/payments')}
    </div>
  );
}
