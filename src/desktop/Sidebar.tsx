// Adapted from BoardUI (MIT), components/application/dashboard/dashboard-sidebar.tsx (NavItem),
// components/base/kbd/kbd.tsx and components/base/badges/counter.tsx. See ./LICENSE-BoardUI.
import type { MouseEvent, ReactNode } from 'react';
import { router, usePathname, type Href } from 'expo-router';
import { useStore } from '@/store';
import { useScheme } from '@/shared/theme';
import { visibleNotifications } from '@/core/notifications/notifications';
import { friendBalances } from '@/core/balances/balances';
import { totalsByCurrency } from '@/core/insights/insightsCalculator';
import { formatMoney } from '@/core/money/currency';
import { Icon } from '@/shared/components/icons';
import { Avatar } from '@/shared/components/ui';
import { Logo } from '@/shared/components/Logo';
import { NotificationPopover } from './NotificationPopover';

export const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);

/** Keyboard shortcut hint on a small key cap. */
export function Kbd({ children, label }: { children: ReactNode; label?: string }) {
  return (
    <kbd title={label} className="inline-flex items-center justify-center whitespace-nowrap rounded-md bg-surface-2 px-1.5 py-0.5 text-xs font-semibold text-muted">
      {label ? <><span aria-hidden>{children}</span><span className="sr-only">{label}</span></> : children}
    </kbd>
  );
}

// Focus ring by hand: global.css and preflight leave keyboard focus invisible.
export const FOCUS = 'outline-none focus-visible:ring-2 focus-visible:ring-brand';

/**
 * Top-level destinations first pop the root stack back to its bottom entry, then navigate (a tab switches in
 * place, Payments/Notifications sit one above), so sidebar clicks never deepen the stack. Forms and detail
 * pages still push, as on mobile.
 */
export const go = (href: string) => {
  if (router.canDismiss()) router.dismissAll();
  router.navigate(href as Href);
  // Tabs stay mounted and keep their scroll: a sidebar click always lands at the top of the page.
  requestAnimationFrame(() => requestAnimationFrame(() => {
    document.querySelectorAll('main *').forEach((el) => { if (el.scrollTop) el.scrollTop = 0; });
  }));
};

const ROW = `flex h-10 w-full items-center justify-between rounded-lg px-2.5 text-left transition-colors ${FOCUS}`;

/** A real link (middle-click, copy address) whose plain left click navigates in-app. */
export const inApp = (nav: () => void) => (e: MouseEvent) => {
  if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  e.preventDefault();
  nav();
};

function NavItem({ icon, label, href, selected, badge, onPress }: {
  icon: string; label: string; href?: string; selected?: boolean; badge?: ReactNode; onPress?: () => void;
}) {
  const body = (
    <>
      <span className="flex min-w-0 items-center gap-2">
        <Icon name={icon} filled={selected} size={20} color={selected ? '#121110' : '#aaa195'} />
        <span className={`whitespace-nowrap text-sm font-medium ${selected ? 'text-canvas' : 'text-muted'}`}>{label}</span>
      </span>
      {badge}
    </>
  );
  const cls = `${ROW} ${selected ? 'bg-ink' : 'hover:bg-surface-2'}`;
  if (!href) return <button type="button" onClick={onPress} className={`${cls} cursor-pointer`}>{body}</button>;
  return <a href={href} onClick={inApp(() => go(href))} aria-current={selected ? 'page' : undefined} className={cls}>{body}</a>;
}

const NAV: { key: string; label: string; icon: string; href: string; match: (p: string) => boolean }[] = [
  { key: 'home', label: 'Home', icon: 'home', href: '/', match: (p) => p === '/' },
  { key: 'groups', label: 'Groups', icon: 'people', href: '/groups', match: (p) => p.startsWith('/group') },
  { key: 'friends', label: 'Friends', icon: 'person', href: '/friends', match: (p) => p.startsWith('/friend') },
  { key: 'activity', label: 'Activity', icon: 'time', href: '/activity', match: (p) => p === '/activity' },
  { key: 'insights', label: 'Insights', icon: 'pie-chart', href: '/insights', match: (p) => p === '/insights' },
  { key: 'payments', label: 'Payments', icon: 'wallet', href: '/payments', match: (p) => p.startsWith('/payment') },
];

/** Round icon button for the top bar. */
function BarButton({ label, onPress, selected, children }: { label: string; onPress: () => void; selected?: boolean; children: ReactNode }) {
  return (
    <button type="button" aria-label={label} title={label} onClick={onPress} aria-pressed={selected}
      className={`flex h-10 w-10 cursor-pointer items-center justify-center rounded-full transition-colors ${selected ? 'bg-surface-2' : 'hover:bg-surface-2'} ${FOCUS}`}>
      {children}
    </button>
  );
}

/**
 * Top bar above the page (desktop): search on the left (opens ⌘K); on the right the theme switch,
 * settings, notifications (opens the panel) and your profile.
 */
export function TopBar({ onSearch }: { onSearch: () => void }) {
  const path = usePathname();
  const me = useStore((s) => s.users.find((u) => u.id === s.session?.userId));
  const unread = useStore((s) => visibleNotifications(s.notifications, s.notificationPrefs).filter((n) => !n.readAt).length);
  const setTheme = useStore((s) => s.setTheme);
  const dark = useScheme() === 'dark';
  const onAccount = path === '/account';
  const expenses = useStore((s) => s.expenses);
  const settlements = useStore((s) => s.settlements);
  const groups = useStore((s) => s.groups);
  const currency = useStore((s) => s.defaultCurrency);
  const totals = totalsByCurrency(friendBalances({ expenses, settlements }, groups, me?.id ?? '', currency));
  const t = totals.find((x) => x.currency === currency) ?? totals[0];
  const balance = !t || t.net === 0 ? { text: 'Settled up', cls: 'text-muted' }
    : t.net > 0 ? { text: `You’re owed ${formatMoney(t.net, t.currency)}`, cls: 'text-owed' }
    : { text: `You owe ${formatMoney(-t.net, t.currency)}`, cls: 'text-owe' };
  return (
    <header className="flex h-16 shrink-0 items-center gap-2 px-4">
      <button type="button" onClick={onSearch}
        className={`flex h-10 w-full max-w-[360px] cursor-pointer items-center gap-2 rounded-lg bg-surface pl-3.5 pr-2 transition-colors text-left text-sm text-muted hover:bg-surface-2 ${FOCUS}`}>
        <Icon name="search" size={16} />
        <span className="flex-1">Search groups, friends and expenses</span>
        <Kbd label={isMac ? 'Command K' : 'Control K'}>{isMac ? '⌘K' : 'Ctrl K'}</Kbd>
      </button>
      <span className="flex-1" />
      <BarButton label={dark ? 'Switch to light mode' : 'Switch to dark mode'} onPress={() => setTheme(dark ? 'light' : 'dark')}>
        <Icon name={dark ? 'sunny' : 'moon'} size={20} color="#faf9f7" />
      </BarButton>
      <BarButton label="Settings" selected={onAccount} onPress={() => go('/account')}>
        <Icon name="settings" filled={onAccount} size={20} color="#faf9f7" />
      </BarButton>
      <NotificationPopover selected={path === '/notifications'}
        className={`relative flex h-10 w-10 items-center justify-center rounded-full transition-colors ${path === '/notifications' ? 'bg-surface-2' : 'hover:bg-surface-2'} ${FOCUS}`}>
        <Icon name="notifications" filled={path === '/notifications'} size={20} color="#faf9f7" />
        <span className="sr-only">{unread ? `Notifications, ${unread} unread` : 'Notifications'}</span>
        {unread > 0 && <span className="absolute -right-0.5 -top-0.5 min-w-[18px] rounded-full bg-brand px-1 text-center text-[11px] font-semibold leading-[18px] text-canvas">{unread > 99 ? '99+' : unread}</span>}
      </NotificationPopover>
      <a href="/account" aria-label={`${me?.name ?? 'Your'} profile`} onClick={inApp(() => go('/account'))}
        className={`ml-1 flex h-12 items-center gap-2.5 rounded-lg pl-1.5 pr-3 transition-colors hover:bg-surface-2 ${FOCUS}`}>
        <Avatar user={me} size={36} />
        <span className="flex min-w-0 flex-col leading-tight">
          <span className="max-w-[180px] truncate text-sm font-medium text-ink">{me?.name?.split(' ')[0] ?? 'Account'}</span>
          <span className={`whitespace-nowrap text-xs font-medium tabular-nums ${balance.cls}`}>{balance.text}</span>
        </span>
      </a>
    </header>
  );
}

export function Sidebar() {
  const path = usePathname();
  return (
    <aside className="flex h-full w-[248px] shrink-0 flex-col overflow-y-auto rounded-xl bg-surface p-3">
      <a href="/" aria-label="fracX, go to Home" onClick={inApp(() => go('/'))}
        className={`flex items-center gap-2.5 rounded-lg px-2 py-1.5 hover:opacity-80 ${FOCUS}`}>
        <Logo size={32} />
        <span className="text-lg font-semibold tracking-tight text-ink">fracX</span>
      </a>
      <a
        href="/expense/add"
        onClick={inApp(() => router.push('/expense/add'))}
        className={`mt-5 flex h-10 items-center justify-center gap-1.5 rounded-lg bg-ink px-4 text-sm font-semibold text-canvas transition-opacity hover:opacity-90 active:opacity-80 ${FOCUS}`}
      >
        <Icon name="add" filled size={18} color="#121110" />
        Add expense
      </a>
      <nav aria-label="Main" className="mt-5 flex flex-col gap-1">
        {NAV.map((n) => <NavItem key={n.key} icon={n.icon} label={n.label} href={n.href} selected={n.match(path)} />)}
      </nav>
      {/* Account pages sit apart at the bottom, as in most dashboards */}
      <nav aria-label="Account" className="mt-auto flex flex-col gap-1 pt-6">
        <NavItem icon="settings" label="Settings" href="/account" selected={path === '/account'} />
      </nav>
    </aside>
  );
}
