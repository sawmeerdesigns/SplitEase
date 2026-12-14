// Adapted from BoardUI (MIT), components/application/settings/settings-modal.tsx (nav rail) and
// components/application/settings/settings-rows.tsx. See ./LICENSE-BoardUI.
import { useState, type ReactNode } from 'react';
import { useStore } from '@/store';
import { CURRENCIES } from '@/core/money/currency';
import { Icon } from '@/shared/components/icons';
import { Toggle } from '@/shared/components/ui';
import { ChangePassword, PaymentQrEditor, PREFS, ProfileCard, ProfileQr } from '@/features/profile';
import type { Currency, NotificationPrefs } from '@/core/types';
import { Select } from './DataTable';
import { FOCUS } from './Sidebar';

export interface AccountActions {
  saveSetting: (patch: { defaultCurrency?: Currency; notificationPrefs?: NotificationPrefs }) => void;
  exportCsv: () => void;
  exportJson: () => void;
  importJson: () => void;
  doSync: () => void;
  syncing: boolean;
  resetDemo: () => void;
  logout: () => void;
  deleteAccount: () => void;
}

type Page = 'profile' | 'qr' | 'preferences' | 'password' | 'data' | 'session';

function Card({ children }: { children: ReactNode }) {
  return <div className="flex w-full flex-col rounded-xl bg-surface pl-3">{children}</div>;
}

function SectionLabel({ children }: { children: ReactNode }) {
  return <p className="mb-2 mt-6 w-full px-3 text-sm font-medium text-muted first:mt-0">{children}</p>;
}

/** One label + control row; rows are told apart by spacing, no dividers. */
function SettingsRow({ label, description, children }: { label: string; description?: string; children?: ReactNode }) {
  return (
    <div className="flex min-h-[52px] w-full items-center justify-between gap-4 py-2.5 pr-2.5">
      <div className="flex min-w-0 flex-col">
        <p className="text-sm text-ink">{label}</p>
        {description && <p className="text-xs text-muted">{description}</p>}
      </div>
      {children}
    </div>
  );
}

const BTN = `h-9 shrink-0 cursor-pointer rounded-lg px-4 transition-colors text-sm font-semibold disabled:cursor-default disabled:opacity-50 ${FOCUS}`;
const SECONDARY = `${BTN} bg-surface-2 text-ink hover:bg-line`;

/**
 * Desktop Account: a settings rail on the left, one section at a time on the right. Same settings and actions
 * as the mobile Account screen; profile, payment QR and password reuse the app's own editors.
 */
export function AccountSettings({ a }: { a: AccountActions }) {
  const s = useStore();
  const cloud = s.session?.mode === 'cloud';
  const demo = s.session?.mode === 'demo';
  const [page, setPage] = useState<Page>('profile');
  const nav: { page: Page; label: string; icon: string }[] = [
    { page: 'profile', label: 'Profile', icon: 'person-circle' },
    { page: 'qr', label: 'Payment QR', icon: 'qr-code' },
    { page: 'preferences', label: 'Currency and notifications', icon: 'options' },
    ...(cloud ? [{ page: 'password' as const, label: 'Password', icon: 'key' }] : []),
    { page: 'data', label: cloud ? 'Backup and sync' : 'Backup', icon: 'download' },
    { page: 'session', label: 'Session', icon: 'log-out' },
  ];
  const current = nav.find((n) => n.page === page) ?? nav[0];

  return (
    <div className="flex min-h-0 flex-1">
      <nav aria-label="Account sections" className="flex w-60 shrink-0 flex-col gap-1 overflow-y-auto bg-surface p-2.5">
        {nav.map((n) => {
          const selected = n.page === current.page;
          return (
            <button
              key={n.page}
              type="button"
              aria-current={selected ? 'page' : undefined}
              onClick={() => setPage(n.page)}
              className={`flex h-10 w-full cursor-pointer items-center gap-2.5 rounded-lg px-2.5 text-left transition-colors duration-150 ${selected ? 'bg-surface-2' : 'hover:bg-surface-2'} ${FOCUS}`}
            >
              <Icon name={n.icon} filled={selected} size={18} color={selected ? '#faf9f7' : '#aaa195'} />
              <span className={`truncate text-sm font-medium ${selected ? 'text-ink' : 'text-muted'}`}>{n.label}</span>
            </button>
          );
        })}
      </nav>

      <div className="flex min-w-0 flex-1 flex-col">
        <h2 className="shrink-0 px-8 pb-3 pt-8 text-xl font-semibold text-ink">{current.label}</h2>
        <div className="min-h-0 flex-1 overflow-y-auto px-8 pb-8">
          <div className="max-w-[640px]">
            {current.page === 'profile' && <><ProfileCard /><div className="mt-4"><ProfileQr /></div></>}
            {current.page === 'qr' && <PaymentQrEditor />}
            {current.page === 'password' && <ChangePassword />}

            {current.page === 'preferences' && (
              <>
                <SectionLabel>Display currency</SectionLabel>
                <Card>
                  <SettingsRow label="Currency" description="Used for friend totals, new groups and combined insights. Expenses keep their own currency.">
                    <Select<Currency>
                      label="Display currency"
                      value={s.defaultCurrency}
                      onChange={(c) => a.saveSetting({ defaultCurrency: c })}
                      options={CURRENCIES.map((c) => ({ value: c.code, label: `${c.symbol} ${c.code}` }))}
                    />
                  </SettingsRow>
                </Card>
                <SectionLabel>Notifications</SectionLabel>
                <Card>
                  {PREFS.map(([key, label, sub]) => (
                    <SettingsRow key={key} label={label} description={sub}>
                      <Toggle value={s.notificationPrefs[key]} onValueChange={(v) => a.saveSetting({ notificationPrefs: { ...s.notificationPrefs, [key]: v } })} accessibilityLabel={label} />
                    </SettingsRow>
                  ))}
                </Card>
                {demo && <p className="mt-2 px-3 text-xs text-muted">In the demo, these settings filter the sample notifications on this device.</p>}
              </>
            )}

            {current.page === 'data' && (
              <>
                <SectionLabel>Export</SectionLabel>
                <Card>
                  <SettingsRow label="Expenses as CSV" description="Every expense on this device, one row each">
                    <button type="button" onClick={a.exportCsv} className={SECONDARY}>Download CSV</button>
                  </SettingsRow>
                  <SettingsRow label="Full backup as JSON" description="People, groups, expenses, payments, activity and notifications">
                    <button type="button" onClick={a.exportJson} className={SECONDARY}>Download JSON</button>
                  </SettingsRow>
                </Card>
                <SectionLabel>Import</SectionLabel>
                <Card>
                  <SettingsRow label="Import a JSON backup" description="From another fracX account, added here as a copy. People come in as guests">
                    <button type="button" onClick={a.importJson} className={SECONDARY}>Choose file</button>
                  </SettingsRow>
                </Card>
                {cloud && (
                  <>
                    <SectionLabel>Cloud sync</SectionLabel>
                    <Card>
                      <SettingsRow label="Sync now" description="Push changes from this device and pull everyone else’s">
                        <button type="button" disabled={a.syncing} onClick={a.doSync} className={SECONDARY}>{a.syncing ? 'Syncing…' : 'Sync now'}</button>
                      </SettingsRow>
                    </Card>
                  </>
                )}
              </>
            )}

            {current.page === 'session' && (
              <Card>
                {demo && (
                  <SettingsRow label="Reset demo data" description="All demo changes are replaced with fresh sample data">
                    <button type="button" onClick={a.resetDemo} className={SECONDARY}>Reset demo</button>
                  </SettingsRow>
                )}
                <SettingsRow label="Log out" description={cloud ? 'Unsynced changes are pushed first' : 'The demo workspace will be cleared'}>
                  <button type="button" onClick={a.logout} className={`${BTN} bg-owe/10 text-owe hover:bg-owe/20`}>Log out</button>
                </SettingsRow>
                {cloud && (
                  <SettingsRow label="Delete account" description="Removes your profile, pictures and share links for good">
                    <button type="button" onClick={a.deleteAccount} className={`${BTN} bg-owe/10 text-owe hover:bg-owe/20`}>Delete account</button>
                  </SettingsRow>
                )}
              </Card>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
