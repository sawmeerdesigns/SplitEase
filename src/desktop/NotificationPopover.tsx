// Adapted from BoardUI (MIT), components/application/notification-center/notification-center.tsx,
// components/application/app-shell/notification-bell.tsx and components/base/popover/popover.tsx. See ./LICENSE-BoardUI.
import { useState, type ReactNode } from 'react';
import { Button, Dialog, DialogTrigger, Heading, Popover } from 'react-aria-components';
import { router, type Href } from 'expo-router';
import { useFirstLoad, useStore } from '@/store';
import { notificationHref, visibleNotifications } from '@/core/notifications/notifications';
import { Icon } from '@/shared/components/icons';
import { relDate } from '@/shared/components/ui';
import { ICON } from '@/features/notifications';
import { FOCUS, go } from './Sidebar';

/**
 * The top bar's bell opens this panel in place: unread count, mark all read, the newest
 * notifications (a click marks one read and opens what it is about), and a link to the full /notifications page.
 */
export function NotificationPopover({ className, selected, children }: { className: string; selected: boolean; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  // Built here, not at module level: Sidebar and this file import each other.
  const SMALL = `h-8 cursor-pointer rounded-lg px-3 transition-colors text-xs font-semibold disabled:cursor-default disabled:opacity-40 ${FOCUS}`;
  const loading = useFirstLoad();
  const { notifications, notificationPrefs, expenses, groups, markNotificationsRead } = useStore();
  const items = visibleNotifications(notifications, notificationPrefs);
  const unread = items.filter((n) => !n.readAt);
  const muted = Object.values(notificationPrefs).some((v) => !v);
  const leave = (href: string, top = false) => {
    setOpen(false);
    if (top) go(href);
    else router.push(href as Href);
  };

  return (
    <DialogTrigger isOpen={open} onOpenChange={setOpen}>
      <Button aria-current={selected ? 'page' : undefined} className={`${className} cursor-pointer`}>{children}</Button>
      <Popover placement="bottom end" offset={8} className="z-50 w-[400px] max-w-[calc(100vw-24px)] outline-none transition-[opacity,transform] origin-top-right duration-150 ease-out data-[entering]:scale-95 data-[entering]:opacity-0 data-[exiting]:scale-95 data-[exiting]:opacity-0 motion-reduce:data-[entering]:scale-100 motion-reduce:data-[exiting]:scale-100">
        <Dialog aria-label="Notifications" className="flex max-h-[min(600px,80vh)] flex-col overflow-hidden rounded-xl bg-surface outline-none">
          <div className="flex items-start justify-between gap-4 p-4 pb-2">
            <div className="flex min-w-0 flex-col gap-0.5">
              <Heading slot="title" className="text-base font-semibold text-ink">Notifications</Heading>
              <p className="text-sm text-muted">{unread.length ? `${unread.length} unread` : 'All caught up'}</p>
            </div>
            <Button isDisabled={!unread.length} onPress={() => markNotificationsRead(unread.map((n) => n.id))} className={`${SMALL} text-brand hover:bg-surface-2`}>
              Mark all read
            </Button>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-2">
            {loading === 'loading' ? (
              // Same shape as the rows below, so nothing jumps when they arrive
              <ul aria-label="Loading notifications" className="flex animate-pulse flex-col gap-1 motion-reduce:animate-none">
                {[0, 1, 2, 3].map((i) => (
                  <li key={i} className="flex gap-3 px-2 py-2.5">
                    <span className="h-9 w-9 shrink-0 rounded-full bg-surface-2" />
                    <span className="flex flex-1 flex-col gap-2 pt-1"><span className="h-3.5 w-3/5 rounded-md bg-surface-2" /><span className="h-3 w-4/5 rounded-md bg-surface-2" /></span>
                  </li>
                ))}
              </ul>
            ) : loading ? (
              <div className="flex min-h-56 flex-col items-center justify-center gap-2 px-6 text-center">
                <span className="flex h-11 w-11 items-center justify-center rounded-full bg-surface-2"><Icon name="cloud-offline" size={20} /></span>
                <p className="text-sm font-medium text-ink">Can’t connect right now</p>
                <p className="text-sm text-muted">Your notifications will show here once fracX syncs. We’ll keep trying</p>
              </div>
            ) : !items.length ? (
              <div className="flex min-h-56 flex-col items-center justify-center gap-2 px-6 text-center">
                <span className="flex h-11 w-11 items-center justify-center rounded-full bg-surface-2"><Icon name="notifications" size={20} /></span>
                <p className="text-sm font-medium text-ink">Notifications will show here</p>
                <p className="text-sm text-muted">
                  New and edited expenses you’re part of, groups you’re added to or removed from, and payments to confirm{muted ? '. Some kinds are turned off in Account' : ''}
                </p>
                {muted && <Button onPress={() => leave('/account', true)} className={`${SMALL} mt-2 bg-surface-2 text-ink hover:bg-line`}>Notification settings</Button>}
              </div>
            ) : (
              <ul className="flex flex-col gap-1">
                {items.slice(0, 30).map((n) => {
                  const href = notificationHref(n, { expense: (id) => expenses.some((e) => e.id === id), group: (id) => groups.some((g) => g.id === id) });
                  return (
                    <li key={n.id}>
                      <button
                        type="button"
                        onClick={() => {
                          markNotificationsRead([n.id]);
                          if (href) leave(href);
                        }}
                        className={`flex w-full cursor-pointer gap-3 rounded-lg px-2 py-2.5 text-left transition-colors hover:bg-surface-2 ${n.readAt ? 'opacity-70' : ''} ${FOCUS}`}
                      >
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-surface-2"><Icon name={ICON[n.type] ?? 'notifications'} size={16} color="#faf9f7" /></span>
                        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                          <span className="flex items-start justify-between gap-3">
                            <span className={`min-w-0 text-sm text-ink ${n.readAt ? '' : 'font-semibold'}`}>{n.title}</span>
                            <span className="flex shrink-0 items-center gap-2">
                              <span className="whitespace-nowrap text-xs text-muted">{relDate(n.at)}{n.demo ? ', demo' : ''}</span>
                              {!n.readAt && <span className="h-2 w-2 rounded-full bg-brand" aria-label="Unread" />}
                            </span>
                          </span>
                          {!!n.message && <span className="text-sm text-muted">{n.message}</span>}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
          <div className="p-2">
            <Button onPress={() => leave('/notifications', true)} className={`h-9 w-full cursor-pointer rounded-lg text-sm font-medium text-ink transition-colors hover:bg-surface-2 ${FOCUS}`}>
              {items.length > 30 ? `View all ${items.length}` : 'See all notifications'}
            </Button>
          </div>
        </Dialog>
      </Popover>
    </DialogTrigger>
  );
}
