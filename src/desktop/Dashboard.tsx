// Adapted from BoardUI (MIT), components/application/dashboard (stat cards row, chart cards, list panels). See ./LICENSE-BoardUI.
import type { ReactNode } from 'react';
import { router, type Href } from 'expo-router';
import { useStore, useMe } from '@/store';
import { CATEGORIES } from '@/core/categories/categories';
import { friendBalances, groupBalances } from '@/core/balances/balances';
import { insightsFor, totalsByCurrency } from '@/core/insights/insightsCalculator';
import { formatMoney } from '@/core/money/currency';
import type { Category } from '@/core/types';
import { ActivityRow } from '@/features/activity';
import { BarChart, RankList } from '@/shared/components/charts/Charts';
import { Icon } from '@/shared/components/icons';
import { Avatar, Empty } from '@/shared/components/ui';
import { StatCards } from './StatCards';
import { FOCUS, inApp } from './Sidebar';

/** One dashboard panel: a title, a short muted line saying what it shows, the content, and an optional link. */
function Panel({ title, sub, link, className = '', children }: { title: string; sub?: string; link?: { label: string; href: string }; className?: string; children: ReactNode }) {
  return (
    <section className={`flex min-w-0 flex-col rounded-2xl bg-surface p-5 ${className}`}>
      <header className="mb-4 flex items-start justify-between gap-3">
        <div>
          <h2 className="text-[15px] font-semibold text-ink">{title}</h2>
          {sub && <p className="mt-0.5 text-xs text-muted">{sub}</p>}
        </div>
        {link && (
          <a href={link.href} onClick={inApp(() => router.push(link.href as Href))} className={`whitespace-nowrap rounded-md text-[13px] font-medium text-brand hover:opacity-80 ${FOCUS}`}>{link.label}</a>
        )}
      </header>
      {children}
    </section>
  );
}

const QUICK: { icon: string; label: string; href: Href }[] = [
  { icon: 'add-circle', label: 'Add an expense', href: '/expense/add' },
  { icon: 'scan', label: 'Scan a receipt', href: '/expense/scan' },
  { icon: 'chatbubble-ellipses', label: 'Describe an expense', href: '/expense/assistant' },
  { icon: 'cash', label: 'Settle up', href: '/settle' },
  { icon: 'people', label: 'Start a group', href: '/group/new' },
];

/**
 * Desktop Home: the figures first (one card per currency, never added across currencies), then three panels
 * (where the money goes over time, by category, who it sits with), then what happened recently beside the
 * things you can do next. Same numbers as the mobile Home and Insights.
 */
export function Dashboard() {
  const me = useMe();
  const { users, groups, expenses, settlements, activity, defaultCurrency } = useStore();
  const data = { expenses, settlements };
  const fb = friendBalances(data, groups, me, defaultCurrency);
  const totals = totalsByCurrency(fb);
  const active = groups.filter((g) => Object.values(groupBalances(data, g.id)).some((v) => v !== 0)).length;
  const r = insightsFor({ expenses, settlements, groups }, me, defaultCurrency);
  const months = r.monthly.map((m) => ({ label: new Date(m.year, m.month, 1).toLocaleDateString(undefined, { month: 'short' }), value: m.value }));
  const thisMonth = months[months.length - 1]?.value ?? 0;
  const top = users
    .filter((u) => u.id !== me && fb[u.id]?.total)
    .map((u) => ({ user: u, total: fb[u.id].total }))
    .sort((a, b) => Math.abs(b.total) - Math.abs(a.total))
    .slice(0, 5);
  const recent = [...activity].sort((a, b) => b.at.localeCompare(a.at)).slice(0, 5);

  return (
    <div className="flex flex-col gap-3 p-4 pb-10">
      <StatCards totals={totals} active={active} />

      <div className="grid grid-cols-3 gap-3">
        <Panel title="Your spending" sub={`Your share, last 6 months, ${defaultCurrency}`} link={{ label: 'Insights', href: '/insights' }}>
          <BarChart data={months} />
          <p className="mt-3 text-xs text-muted">This month <span className="font-medium text-ink">{formatMoney(thisMonth, defaultCurrency)}</span></p>
        </Panel>
        <Panel title="By category" sub={`Your share, ${defaultCurrency}`}>
          <RankList currency={defaultCurrency} empty="Categories show here after your first expense"
            data={(Object.keys(r.byCategory) as Category[]).map((c) => ({ label: CATEGORIES[c].label, icon: CATEGORIES[c].icon, value: r.byCategory[c]! })).sort((a, b) => b.value - a.value).slice(0, 5)} />
        </Panel>
        <Panel title="Biggest balances" sub="Who owes whom, across groups" link={{ label: 'All friends', href: '/friends' }}>
          {top.length ? (
            <ul className="-mx-2 flex flex-col">
              {top.map((f) => (
                <li key={f.user.id}>
                  <a href={`/friend/${f.user.id}`} onClick={inApp(() => router.push(`/friend/${f.user.id}` as Href))}
                    className={`flex items-center gap-3 rounded-xl px-2 py-2 hover:bg-surface-2 ${FOCUS}`}>
                    <Avatar user={f.user} size={32} />
                    <span className="min-w-0 flex-1 truncate text-sm text-ink">{f.user.name}</span>
                    <span className="text-right">
                      <span className={`block text-[11px] ${f.total > 0 ? 'text-owed' : 'text-owe'}`}>{f.total > 0 ? 'owes you' : 'you owe'}</span>
                      <span className={`block text-sm font-semibold ${f.total > 0 ? 'text-owed' : 'text-owe'}`}>{formatMoney(Math.abs(f.total), defaultCurrency)}</span>
                    </span>
                  </a>
                </li>
              ))}
            </ul>
          ) : (
            <Empty inline icon="checkmark-circle" title="You’re all square" body="Nobody owes anything right now" />
          )}
        </Panel>
      </div>

      <div className="grid grid-cols-3 gap-3">
        <Panel title="Recent activity" sub="The latest from you and your friends" link={{ label: 'All activity', href: '/activity' }} className="col-span-2">
          {recent.length ? <div className="flex flex-col gap-2">{recent.map((a) => <ActivityRow key={a.id} a={a} />)}</div>
            : <Empty inline icon="time" title="Quiet so far" body="Expenses, edits and payments will appear here" />}
        </Panel>
        <Panel title="Quick actions" sub="Start something new">
          <ul className="-mx-2 flex flex-col">
            {QUICK.map((q) => (
              <li key={q.label}>
                <a href={String(q.href)} onClick={inApp(() => router.push(q.href))}
                  className={`flex items-center gap-3 rounded-xl px-2 py-2.5 hover:bg-surface-2 ${FOCUS}`}>
                  <span className="flex h-9 w-9 items-center justify-center rounded-full bg-surface-2"><Icon name={q.icon} size={18} color="#d4d4d4" /></span>
                  <span className="flex-1 text-sm font-medium text-ink">{q.label}</span>
                  <Icon name="chevron-forward" size={16} />
                </a>
              </li>
            ))}
          </ul>
        </Panel>
      </div>
    </div>
  );
}
