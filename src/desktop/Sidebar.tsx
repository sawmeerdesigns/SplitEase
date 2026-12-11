// Adapted from BoardUI (MIT), components/application/dashboard/dashboard-sidebar.tsx (NavItem),
// components/base/kbd/kbd.tsx and components/base/badges/counter.tsx. See ./LICENSE-BoardUI.
import type { MouseEvent, ReactNode } from 'react';
import { router, usePathname, type Href } from 'expo-router';
import { useStore } from '@/store';
import { visibleNotifications } from '@/core/notifications/notifications';
import { Icon } from '@/shared/components/icons';
import { NotificationPopover } from './NotificationPopover';

export const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);

/** Keyboard shortcut hint on a small pill. */
export function Kbd({ children, label }: { children: ReactNode; label?: string }) {
  return (
    <kbd title={label} className="inline-flex items-center justify-center whitespace-nowrap rounded-full bg-surface-2 px-1.5 py-0.5 font-sans text-xs font-semibold text-muted">
      {label ? <><span aria-hidden>{children}</span><span className="sr-only">{label}</span></> : children}
    </kbd>
  );
}

/** Small numeric pill (unread totals). */
function Counter({ children, selected }: { children: ReactNode; selected: boolean }) {
  return (
    <span className={`inline-flex items-center justify-center whitespace-nowrap rounded px-1 text-xs font-semibold ${selected ? 'bg-brand text-ink' : 'bg-surface-2 text-muted'}`}>
      {children}
    </span>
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
};

const ROW = `flex w-full items-center justify-between rounded-xl p-2 text-left transition-colors ${FOCUS}`;

function NavItem({ icon, label, href, selected, badge, onPress, popover }: {
  icon: string; label: string; href?: string; selected?: boolean; badge?: ReactNode; onPress?: () => void; popover?: boolean;
}) {
  const body = (
    <>
      <span className="flex min-w-0 items-center gap-2">
        <Icon name={icon} filled={selected} size={20} color={selected ? '#d4d4d4' : '#9b9b9b'} />
        <span className={`whitespace-nowrap text-sm font-medium ${selected ? 'text-ink' : 'text-muted'}`}>{label}</span>
      </span>
      {badge}
    </>
  );
  const cls = `${ROW} ${selected ? 'bg-surface-2' : 'hover:bg-surface-2'}`;
  if (popover) return <NotificationPopover className={cls} selected={!!selected}>{body}</NotificationPopover>;
  if (!href) return <button type="button" onClick={onPress} className={`${cls} cursor-pointer`}>{body}</button>;
  // A real link (middle-click, copy address); a plain click navigates in-app.
  const onClick = (e: MouseEvent) => {
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    go(href);
  };
  return <a href={href} onClick={onClick} aria-current={selected ? 'page' : undefined} className={cls}>{body}</a>;
}

const NAV: { key: string; label: string; icon: string; href: string; match: (p: string) => boolean }[] = [
  { key: 'home', label: 'Home', icon: 'home', href: '/', match: (p) => p === '/' },
  { key: 'groups', label: 'Groups', icon: 'people', href: '/groups', match: (p) => p.startsWith('/group') },
  { key: 'friends', label: 'Friends', icon: 'person', href: '/friends', match: (p) => p.startsWith('/friend') },
  { key: 'activity', label: 'Activity', icon: 'time', href: '/activity', match: (p) => p === '/activity' },
  { key: 'insights', label: 'Insights', icon: 'pie-chart', href: '/insights', match: (p) => p === '/insights' },
  { key: 'payments', label: 'Payments', icon: 'wallet', href: '/payments', match: (p) => p.startsWith('/payment') },
  { key: 'notifications', label: 'Notifications', icon: 'notifications', href: '/notifications', match: (p) => p === '/notifications' },
  { key: 'account', label: 'Account', icon: 'person-circle', href: '/account', match: (p) => p === '/account' },
];

export function Sidebar({ onSearch }: { onSearch: () => void }) {
  const path = usePathname();
  const unread = useStore((s) => visibleNotifications(s.notifications, s.notificationPrefs).filter((n) => !n.readAt).length);
  return (
    <aside className="flex h-full w-[260px] shrink-0 flex-col gap-3 overflow-y-auto rounded-2xl border border-line bg-surface p-3">
      <a href="/" aria-label="SplitEase, go to Home" className="block cursor-pointer rounded-lg px-2 pt-1 text-xl font-semibold tracking-tight text-ink hover:opacity-80"
        onClick={(e) => { if (e.button === 0 && !e.metaKey && !e.ctrlKey) { e.preventDefault(); go('/'); } }}>SplitEase</a>
      <a
        href="/expense/add"
        onClick={(e) => { if (e.button === 0 && !e.metaKey && !e.ctrlKey) { e.preventDefault(); router.push('/expense/add'); } }}
        className={`flex h-10 items-center justify-center gap-1.5 rounded-full bg-ink px-4 text-sm font-semibold text-canvas hover:opacity-90 ${FOCUS}`}
      >
        <Icon name="add" filled size={18} color="#191919" />
        Add expense
      </a>
      <NavItem icon="search" label="Search" onPress={onSearch} badge={<Kbd label={isMac ? 'Command K' : 'Control K'}>{isMac ? '⌘K' : 'Ctrl K'}</Kbd>} />
      <nav aria-label="Main" className="flex flex-col gap-0.5">
        {NAV.map((n) => {
          const selected = n.match(path);
          return (
            <NavItem
              key={n.key}
              icon={n.icon}
              label={n.label}
              href={n.href}
              selected={selected}
              badge={n.key === 'notifications' && unread > 0 ? <Counter selected={selected}>{unread > 99 ? '99+' : unread}</Counter> : undefined}
              popover={n.key === 'notifications'}
            />
          );
        })}
      </nav>
    </aside>
  );
}
