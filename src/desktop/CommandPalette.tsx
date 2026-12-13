// Adapted from BoardUI (MIT), components/base/command-palette/command-palette.tsx. See ./LICENSE-BoardUI.
import { useState, type ReactNode } from 'react';
import {
  Autocomplete, Button, Dialog, Header, Input, Menu, MenuItem, MenuSection, Modal, ModalOverlay, SearchField,
} from 'react-aria-components';
import { router, type Href } from 'expo-router';
import { formatMoney } from '@/core/money/currency';
import { Icon } from '@/shared/components/icons';
import { useSearch } from '@/features/search';
import { FOCUS, Kbd, go } from './Sidebar';

const PAGES: { label: string; icon: string; href: string }[] = [
  { label: 'Add expense', icon: 'add-circle', href: '/expense/add' },
  { label: 'Settle up', icon: 'swap-horizontal', href: '/settle' },
  { label: 'Home', icon: 'home', href: '/' },
  { label: 'Groups', icon: 'people', href: '/groups' },
  { label: 'Friends', icon: 'person', href: '/friends' },
  { label: 'Activity', icon: 'time', href: '/activity' },
  { label: 'Insights', icon: 'pie-chart', href: '/insights' },
  { label: 'Payments', icon: 'wallet', href: '/payments' },
  { label: 'Notifications', icon: 'notifications', href: '/notifications' },
  { label: 'Account', icon: 'person-circle', href: '/account' },
];

const FORMS = new Set(['/expense/add', '/settle']);

function Item({ id, icon, label, detail }: { id: string; icon: string; label: string; detail?: ReactNode }) {
  return (
    <MenuItem
      id={id}
      textValue={label}
      className="flex min-h-9 w-full cursor-pointer items-center gap-2.5 rounded-lg px-2 py-1.5 text-left outline-none data-[focused]:bg-surface-2"
    >
      <Icon name={icon} size={16} />
      <span className="min-w-0 flex-1 truncate text-sm font-medium text-ink">{label}</span>
      {detail ? <span className="shrink-0 text-xs tabular-nums text-muted">{detail}</span> : null}
    </MenuItem>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <MenuSection className="flex flex-col gap-0.5 pt-1.5 first:pt-0">
      <Header className="px-2 pb-0.5 pt-1 text-xs font-medium text-muted">{title}</Header>
      {children}
    </MenuSection>
  );
}

/**
 * ⌘K: jump to a page or find a group, friend or expense (same matching as the /search screen).
 * Arrows move the highlight while the input keeps focus, Enter opens, Escape clears then closes,
 * focus is trapped in the dialog and returns where it was.
 */
export function CommandPalette({ isOpen, onOpenChange }: { isOpen: boolean; onOpenChange: (open: boolean) => void }) {
  const [q, setQ] = useState('');
  const { term, gs, fs, es, groupName } = useSearch(q);
  const pages = PAGES.filter((p) => p.label.toLowerCase().includes(term));
  // Every opening starts fresh (it opens from the parent: ⌘K or the sidebar's Search row).
  const [wasOpen, setWasOpen] = useState(isOpen);
  if (isOpen !== wasOpen) {
    setWasOpen(isOpen);
    if (isOpen) setQ('');
  }

  return (
    <ModalOverlay
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      isDismissable
      className="fixed inset-0 z-50 flex items-start justify-center bg-canvas/60 px-4 pt-[12vh] transition-opacity duration-150 data-[entering]:opacity-0 data-[exiting]:opacity-0"
    >
      <Modal className="flex max-h-[min(520px,76vh)] w-full max-w-[560px] flex-col outline-none transition-[opacity,transform] duration-150 ease-out data-[entering]:scale-95 data-[entering]:opacity-0 data-[exiting]:scale-95 data-[exiting]:opacity-0 motion-reduce:data-[entering]:scale-100 motion-reduce:data-[exiting]:scale-100">
        <Dialog aria-label="Search and commands" className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl bg-surface outline-none">
          <Autocomplete inputValue={q} onInputChange={setQ}>
            <SearchField aria-label="Search groups, friends, expenses and pages" autoFocus className="flex h-11 shrink-0 items-center gap-2.5 pl-3.5 pr-2.5">
              <Icon name="search" size={16} />
              <Input
                placeholder="Search or jump to…"
                className="min-w-0 flex-1 bg-transparent text-sm text-ink outline-none placeholder:text-muted [&::-webkit-search-cancel-button]:hidden"
              />
              {!!q && (
                <Button aria-label="Clear search" className={`flex h-5 w-5 cursor-pointer items-center justify-center rounded-full ${FOCUS}`}>
                  <Icon name="close-circle" filled size={16} />
                </Button>
              )}
            </SearchField>
            <Menu
              aria-label="Results"
              onAction={(key) => {
                onOpenChange(false);
                const href = String(key);
                if (FORMS.has(href) || !PAGES.some((p) => p.href === href)) router.push(href as Href);
                else go(href); // top-level page: don't stack it
              }}
              renderEmptyState={() => (
                <div className="flex min-h-40 flex-col items-center justify-center gap-2 px-6 text-center">
                  <span className="flex h-11 w-11 items-center justify-center rounded-full bg-surface-2"><Icon name="search" size={20} /></span>
                  <p className="text-sm font-medium text-ink">Nothing called “{q.trim()}” yet</p>
                  <p className="text-sm text-muted">Try part of a group, friend or expense name, or a page like Settle up</p>
                </div>
              )}
              className="flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto overscroll-contain p-1.5 outline-none"
            >
              {pages.length > 0 && (
                <Section title="Go to">
                  {pages.map((p) => <Item key={p.href} id={p.href} icon={p.icon} label={p.label} />)}
                </Section>
              )}
              {gs.length > 0 && (
                <Section title="Groups">
                  {gs.map((g) => <Item key={g.id} id={`/group/${g.id}`} icon="people" label={g.name} detail={`${g.memberIds.length} members`} />)}
                </Section>
              )}
              {fs.length > 0 && (
                <Section title="Friends">
                  {fs.map((u) => <Item key={u.id} id={`/friend/${u.id}`} icon="person" label={u.name} detail={u.email} />)}
                </Section>
              )}
              {es.length > 0 && (
                <Section title="Expenses">
                  {es.map((e) => (
                    <Item key={e.id} id={`/expense/${e.id}`} icon="receipt" label={e.description} detail={`${groupName(e.groupId)}, ${formatMoney(e.amount, e.currency)}`} />
                  ))}
                </Section>
              )}
            </Menu>
          </Autocomplete>
          <div className="flex h-9 shrink-0 items-center gap-4 px-3.5 text-xs text-muted">
            <span className="flex items-center gap-1.5"><Kbd label="Arrow up">↑</Kbd><Kbd label="Arrow down">↓</Kbd>Navigate</span>
            <span className="flex items-center gap-1.5"><Kbd label="Enter">↵</Kbd>Open</span>
            <span className="flex items-center gap-1.5"><Kbd label="Escape">Esc</Kbd>Close</span>
          </div>
        </Dialog>
      </Modal>
    </ModalOverlay>
  );
}
